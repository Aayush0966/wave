import { randomInt } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { mediaAttachmentMessageInclude, prisma } from "@wave/db";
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
import {
	announceMessage,
	logExpoPushReceipts,
	sendExpoPush,
} from "../message-notifications";
import { protectedProcedure, router } from "../trpc";

const chat = z.object({ chatId: z.string().min(1) });
const roundInput = chat.extend({ roundId: z.uuid() });
const drawingOrder = [{ createdAt: "desc" }, { id: "desc" }] as const;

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
			// TEMP-DIAG (Dec 2026): knock tracing. Remove once knock delivery is proven.
			const refId = `knock:${chatId}:${Date.now()}`;
			const { peer } = await activePair(ctx, chatId);
			console.log("[knock-diag]", refId, "send", {
				pattern,
				peer: peer.userId,
			});
			const devices = await prisma.pushDevice.findMany({
				where: {
					knocksEnabled: true,
					NOT: { mutedChatIds: { has: chatId } },
					OR: [
						{ knockModes: { has: pattern } },
						// Older Wave builds registered the original three channels together.
						...(pattern === "soft" || pattern === "rumble"
							? []
							: [{ knockModes: { isEmpty: true } }]),
					],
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
			if (!devices.length) {
				// TEMP-DIAG: say exactly which filter killed every device.
				const all = await prisma.pushDevice.findMany({
					where: { session: { userId: peer.userId } },
					select: {
						knocksEnabled: true,
						knockModes: true,
						mutedChatIds: true,
						session: { select: { expiresAt: true } },
					},
				});
				const pref = await prisma.chatKnockPreference.findUnique({
					where: { participantId: peer.id },
					select: { allowed: true },
				});
				const now = new Date();
				console.error("[knock-diag]", refId, "no deliverable device", {
					pattern,
					peerAllows: pref?.allowed ?? null,
					totalDevices: all.length,
					devices: all.map((d) => ({
						knocksEnabled: d.knocksEnabled,
						knockModes: d.knockModes,
						mutedThisChat: d.mutedChatIds.includes(chatId),
						sessionExpired: d.session.expiresAt <= now,
					})),
				});
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This knock mode is unavailable on your partner’s devices.",
				});
			}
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
			console.log("[knock-diag]", refId, "cooldown claimed", {
				claimed: claimed.count,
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
					data: { chatId, userId: peer.userId, type: "knock", pattern },
					ttl: 30,
					channelId: knockChannel(pattern),
				})),
				refId,
			).catch(
				(
					error,
				): {
					ok: boolean;
					error?: string;
					ticketIds?: string[];
				} => {
					console.error("[knock-diag]", refId, "sendExpoPush threw", error);
					return { ok: false, error: "sendExpoPush threw" };
				},
			);
			console.log("[knock-diag]", refId, "delivery", {
				ok: delivery.ok,
				error: delivery.error,
				tickets: delivery.ticketIds ?? [],
			});
			// TEMP-DIAG: receipts arrive after the ticket, so check them in the
			// background and log what Expo/FCM actually did with the push.
			after(async () => {
				await new Promise((resolve) => setTimeout(resolve, 20_000));
				await logExpoPushReceipts(refId, delivery.ticketIds ?? []);
			});
			if (!delivery.ok)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Wave couldn’t confirm delivery of the knock.",
				});
			return { nextKnockAt: now.getTime() + knockCooldownMs };
		}),
	drawing: protectedProcedure
		.input(chat.extend({ messageId: z.string().min(1).optional() }))
		.query(async ({ ctx, input: { chatId, messageId } }) => {
			const { own } = await activePair(ctx, chatId);
			const round = await prisma.drawingRound.findFirst({
				where: {
					chatId,
					...(messageId && {
						messageId,
						message: {
							deletedBy: {
								none: {
									OR: [
										{ deleteType: "EVERYONE" },
										{ chatParticipantId: own.id },
									],
								},
							},
						},
					}),
				},
				orderBy: [...drawingOrder],
			});
			if (!round) return null;
			return {
				id: round.id,
				messageId: round.messageId,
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
			const count = await prisma.$transaction(
				async (tx) => {
					const last = await tx.drawingRound.findFirst({
						where: { chatId },
						orderBy: [...drawingOrder],
					});
					if (
						last?.id !== previousRoundId ||
						(last && last.phase !== "finished")
					)
						return 0;
					const choices = prompts.filter((prompt) => prompt !== last?.prompt);
					const prompt = choices[randomInt(choices.length)] ?? "bicycle";
					const drawerId = last?.drawerId === own.id ? peer.id : own.id;
					const result = await tx.drawingRound.createMany({
						data: {
							chatId,
							drawerId,
							prompt,
							createdAt: new Date(
								Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1),
							),
						},
						skipDuplicates: true,
					});
					return result.count;
				},
				{ isolationLevel: "Serializable" },
			);
			requireRoundChange(count);
			drawingChanged(chatId);
		}),
	sendDrawing: protectedProcedure
		.input(roundInput.extend({ strokes: drawingStrokes }))
		.mutation(async ({ ctx, input: { chatId, roundId, strokes } }) => {
			const { own } = await activePair(ctx, chatId);
			const result = await prisma.$transaction(async (tx) => {
				const claimed = await tx.drawingRound.updateMany({
					where: { chatId, id: roundId, drawerId: own.id, phase: "drawing" },
					data: { strokes, phase: "guessing" },
				});
				if (!claimed.count) {
					const previous = await tx.drawingRound.findFirst({
						where: { chatId, id: roundId, drawerId: own.id },
						select: { message: { include: mediaAttachmentMessageInclude } },
					});
					if (!previous?.message)
						throw new TRPCError({
							code: "CONFLICT",
							message: "This round has changed.",
						});
					return { message: previous.message, created: false };
				}
				const message = await tx.message.create({
					data: {
						chatId,
						senderId: own.id,
						clientMessageId: roundId,
						messageType: "DRAWING",
						messageStatus: "SENT",
						content: "Guess the Drawing",
					},
					include: mediaAttachmentMessageInclude,
				});
				await tx.drawingRound.update({
					where: { id: roundId },
					data: { messageId: message.id },
				});
				return { message, created: true };
			});
			if (result.created)
				after(() => announceMessage(ctx, result.message, ctx.session.user.id));
			drawingChanged(chatId);
			return result.message;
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
