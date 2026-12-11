import { randomInt, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { prisma } from "@wave/db";
import {
	drawingGuessLimit,
	drawingStrokes,
	knockChannel,
	knockCooldownMs,
	knockPattern,
} from "@wave/db/schemas/chat-play";
import { after } from "next/server";
import { z } from "zod";
import { requireChatCanSend } from "../chat-access";
import { broadcast, chatChannel } from "../chat-events";
import type { Context } from "../context";
import { sendExpoPush } from "../message-notifications";
import { protectedProcedure, router } from "../trpc";

const chat = z.object({ chatId: z.string().min(1) });
const roundInput = chat.extend({ roundId: z.uuid() });

async function activePair(ctx: Context, chatId: string) {
	const own = await requireChatCanSend(ctx, chatId);
	const participants = await prisma.chatParticipant.findMany({
		where: { chatId, removedAt: null, chat: { deletedAt: null } },
		select: { id: true, userId: true },
	});
	const peer = participants.find((participant) => participant.id !== own.id);
	if (participants.length !== 2 || own.removedAt || !peer)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "This feature needs an active one-to-one chat.",
		});
	return { own, peer };
}

const prompts = [
	"alarm clock",
	"bicycle",
	"birthday cake",
	"cactus",
	"campfire",
	"cat",
	"coffee mug",
	"crown",
	"diamond",
	"dinosaur",
	"duck",
	"eyeglasses",
	"ferris wheel",
	"guitar",
	"hot air balloon",
	"ice cream",
	"jellyfish",
	"key",
	"kite",
	"lighthouse",
	"moon",
	"mushroom",
	"octopus",
	"panda",
	"pizza",
	"robot",
	"rocket",
	"roller skate",
	"sandcastle",
	"snowman",
	"telescope",
	"toothbrush",
	"turtle",
	"umbrella",
	"watermelon",
];

const normalize = (guess: string) =>
	guess.toLowerCase().replace(/[^a-z0-9]/g, "");

function drawingChanged(chatId: string) {
	after(() => broadcast(chatChannel(chatId), "drawing-updated", {}));
}

function requireRoundChange(count: number) {
	if (!count)
		throw new TRPCError({
			code: "CONFLICT",
			message: "The round changed. Check the board and try again.",
		});
}

export const play = router({
	knocks: protectedProcedure
		.input(chat)
		.query(async ({ ctx, input: { chatId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const prefs = await prisma.chatKnockPreference.findMany({
				where: { participantId: { in: [own.id, peer.id] } },
			});
			const partner = prefs.find((pref) => pref.participantId === peer.id);
			return {
				allowed:
					prefs.find((pref) => pref.participantId === own.id)?.allowed ?? false,
				peerAllows: partner?.allowed ?? false,
				nextKnockAt: partner?.lastKnockedAt
					? partner.lastKnockedAt.getTime() + knockCooldownMs
					: 0,
			};
		}),
	allowKnocks: protectedProcedure
		.input(chat.extend({ allowed: z.boolean() }))
		.mutation(async ({ ctx, input: { chatId, allowed } }) => {
			const { own } = await activePair(ctx, chatId);
			await prisma.chatKnockPreference.upsert({
				where: { participantId: own.id },
				create: { participantId: own.id, allowed },
				update: { allowed },
			});
		}),
	knock: protectedProcedure
		.input(chat.extend({ pattern: knockPattern }))
		.mutation(async ({ ctx, input: { chatId, pattern } }) => {
			const { peer } = await activePair(ctx, chatId);
			const devices = await prisma.pushDevice.findMany({
				where: {
					knocksEnabled: true,
					NOT: { mutedChatIds: { has: chatId } },
					session: {
						userId: peer.userId,
						expiresAt: { gt: new Date() },
						user: {
							chatParticipants: {
								some: { id: peer.id, knockPreference: { allowed: true } },
							},
						},
					},
				},
				select: { token: true },
			});
			if (!devices.length)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Secret Knocks are unavailable on your partner’s devices.",
				});
			const now = new Date();
			const claimed = await prisma.chatKnockPreference.updateMany({
				where: {
					participantId: peer.id,
					allowed: true,
					OR: [
						{ lastKnockedAt: null },
						{
							lastKnockedAt: { lte: new Date(now.getTime() - knockCooldownMs) },
						},
					],
				},
				data: { lastKnockedAt: now },
			});
			if (!claimed.count)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message:
						"Knocks need your partner’s permission and can be sent once every five minutes.",
				});
			const sender = ctx.session.user.name?.trim() || "Someone";
			const delivery = await sendExpoPush(
				devices.map(({ token }) => ({
					token,
					userId: peer.userId,
					title: sender,
					body: "Sent you a Secret Knock.",
					data: { chatId, userId: peer.userId, type: "knock" },
					ttl: 30,
					channelId: knockChannel(pattern),
				})),
				`knock:${chatId}:${now.getTime()}`,
			).catch(() => ({ ok: false }));
			if (!delivery.ok)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Wave couldn’t confirm delivery of the knock.",
				});
			return { nextKnockAt: now.getTime() + knockCooldownMs };
		}),
	drawing: protectedProcedure
		.input(chat)
		.query(async ({ ctx, input: { chatId } }) => {
			const { own } = await activePair(ctx, chatId);
			const round = await prisma.drawingRound.findUnique({ where: { chatId } });
			if (!round) return null;
			return {
				id: round.id,
				phase: round.phase,
				isDrawer: round.drawerId === own.id,
				prompt:
					round.drawerId === own.id || round.phase === "finished"
						? round.prompt
						: null,
				strokes: drawingStrokes.safeParse(round.strokes).data ?? [],
				guesses: round.guesses,
				solved: round.solved,
			};
		}),
	startDrawing: protectedProcedure
		.input(chat.extend({ previousRoundId: z.uuid().optional() }))
		.mutation(async ({ ctx, input: { chatId, previousRoundId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const last = await prisma.drawingRound.findUnique({ where: { chatId } });
			if (last?.id !== previousRoundId || (last && last.phase !== "finished"))
				requireRoundChange(0);
			const choices = prompts.filter((prompt) => prompt !== last?.prompt);
			const prompt = choices[randomInt(choices.length)] ?? "bicycle";
			const drawerId = last?.drawerId === own.id ? peer.id : own.id;
			const data = {
				id: randomUUID(),
				drawerId,
				prompt,
				phase: "drawing",
				guesses: [],
				solved: false,
			};
			const result = last
				? await prisma.drawingRound.updateMany({
						where: { chatId, id: last.id, phase: "finished" },
						data: { ...data, strokes: [] },
					})
				: await prisma.drawingRound.createMany({
						data: { ...data, chatId },
						skipDuplicates: true,
					});
			requireRoundChange(result.count);
			drawingChanged(chatId);
		}),
	sendDrawing: protectedProcedure
		.input(roundInput.extend({ strokes: drawingStrokes }))
		.mutation(async ({ ctx, input: { chatId, roundId, strokes } }) => {
			const { own } = await activePair(ctx, chatId);
			const result = await prisma.drawingRound.updateMany({
				where: { chatId, id: roundId, drawerId: own.id, phase: "drawing" },
				data: { strokes, phase: "guessing" },
			});
			requireRoundChange(result.count);
			drawingChanged(chatId);
		}),
	guess: protectedProcedure
		.input(roundInput.extend({ guess: z.string().trim().min(1).max(60) }))
		.mutation(async ({ ctx, input: { chatId, roundId, guess } }) => {
			const { peer } = await activePair(ctx, chatId);
			const round = await prisma.drawingRound.findFirst({
				where: { chatId, id: roundId, drawerId: peer.id, phase: "guessing" },
			});
			if (!round)
				throw new TRPCError({
					code: "CONFLICT",
					message: "This drawing is no longer open for guesses.",
				});
			const guesses = [...round.guesses, guess];
			const solved = normalize(guess) === normalize(round.prompt);
			const result = await prisma.drawingRound.updateMany({
				where: {
					chatId,
					id: roundId,
					phase: "guessing",
					guesses: { equals: round.guesses },
				},
				data: {
					guesses,
					solved,
					phase:
						solved || guesses.length >= drawingGuessLimit
							? "finished"
							: "guessing",
				},
			});
			requireRoundChange(result.count);
			drawingChanged(chatId);
		}),
	endDrawing: protectedProcedure
		.input(roundInput)
		.mutation(async ({ ctx, input: { chatId, roundId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const result = await prisma.drawingRound.updateMany({
				where: {
					chatId,
					id: roundId,
					OR: [
						{ drawerId: own.id, phase: "drawing" },
						{ drawerId: peer.id, phase: "guessing" },
					],
				},
				data: { phase: "finished" },
			});
			requireRoundChange(result.count);
			drawingChanged(chatId);
		}),
});
