import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { prisma } from "@wave/db";
import { after } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { activePair } from "../chat-access";
import { broadcast, chatChannel } from "../chat-events";
import { sendExpoPush } from "../message-notifications";
import { protectedProcedure, router } from "../trpc";

const chat = z.object({ chatId: z.string().min(1) });
const photo = z.string().max(600000).startsWith("/9j/");
async function jpeg(value: string) {
	try {
		const bytes = await sharp(Buffer.from(value, "base64"), {
			limitInputPixels: 1024 * 1024,
		})
			.rotate()
			.resize(640, 640, { fit: "inside", withoutEnlargement: true })
			.jpeg({ quality: 82 })
			.toBuffer();
		return `data:image/jpeg;base64,${bytes.toString("base64")}`;
	} catch {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Choose a smaller photo.",
		});
	}
}
function conflict(): never {
	throw new TRPCError({
		code: "CONFLICT",
		message: "This changed. Refresh and try again.",
	});
}
function notify(userId: string, chatId: string, body: string, silent = false) {
	after(async () => {
		const devices = await prisma.pushDevice.findMany({
			where: {
				session: { userId, expiresAt: { gt: new Date() } },
				NOT: { mutedChatIds: { has: chatId } },
			},
			select: { token: true },
		});
		await sendExpoPush(
			devices.map(({ token }) => ({
				token,
				userId,
				silent,
				title: "Open Together",
				body,
				ttl: 86400,
				data: { userId, chatId, type: silent ? "widget" : "together" },
			})),
			randomUUID(),
		);
	});
}
export const together = router({
	status: protectedProcedure
		.input(chat)
		.query(async ({ ctx, input: { chatId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const round = await prisma.togetherRound.findUnique({
				where: { chatId },
				select: {
					id: true,
					starter: true,
					partner: true,
					prompt: true,
					second: true,
				},
			});
			if (
				!round ||
				!(
					(round.starter === own.id && round.partner === peer.id) ||
					(round.partner === own.id && round.starter === peer.id)
				)
			)
				return null;
			return {
				id: round.id,
				prompt: round.prompt,
				state: round.second
					? ("open" as const)
					: round.starter === own.id
						? ("waiting" as const)
						: ("invited" as const),
			};
		}),
	reveal: protectedProcedure
		.input(chat.extend({ id: z.uuid() }))
		.query(async ({ ctx, input: { chatId, id } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const row = await prisma.togetherRound.findFirst({
				where: {
					chatId,
					id,
					second: { not: null },
					OR: [
						{ starter: own.id, partner: peer.id },
						{ starter: peer.id, partner: own.id },
					],
				},
			});
			if (!row?.second) return conflict();
			return row.starter === own.id
				? { mine: row.first, theirs: row.second }
				: { mine: row.second, theirs: row.first };
		}),
	contribute: protectedProcedure
		.input(
			chat.extend({
				id: z.uuid().nullable(),
				prompt: z.string().trim().max(140).optional(),
				answer: z.union([
					z.object({ text: z.string().trim().min(1).max(1000) }),
					z.object({ photo }),
				]),
			}),
		)
		.mutation(async ({ ctx, input: { chatId, id, prompt, answer } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const value =
				"text" in answer ? `text:${answer.text}` : await jpeg(answer.photo);
			if (prompt) {
				const data = {
					starter: own.id,
					partner: peer.id,
					prompt,
					first: value,
					second: null,
					id: randomUUID(),
				};
				const result = id
					? await prisma.togetherRound.updateMany({
							where: { chatId, id, second: { not: null } },
							data,
						})
					: await prisma.togetherRound.createMany({
							data: [{ chatId, ...data }],
							skipDuplicates: true,
						});
				if (!result.count) conflict();
			} else {
				if (!id) return conflict();
				const result = await prisma.togetherRound.updateMany({
					where: {
						chatId,
						id,
						partner: own.id,
						starter: peer.id,
						second: null,
					},
					data: { second: value },
				});
				if (!result.count) conflict();
			}
			after(() => broadcast(chatChannel(chatId), "together-updated", {}));
			notify(
				peer.userId,
				chatId,
				prompt
					? "A sealed surprise is waiting in your chat."
					: "Both answers are ready to open.",
			);
		}),
	dismiss: protectedProcedure
		.input(chat.extend({ id: z.uuid() }))
		.mutation(async ({ ctx, input: { chatId, id } }) => {
			await activePair(ctx, chatId);
			await prisma.togetherRound.deleteMany({
				where: { chatId, id, second: null },
			});
			after(() => broadcast(chatChannel(chatId), "together-updated", {}));
		}),
	widget: protectedProcedure
		.input(chat)
		.query(async ({ ctx, input: { chatId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const [mine, theirs] = await Promise.all(
				[own, peer].map((p) =>
					prisma.photoWidget.findUnique({
						where: { userId: p.userId },
						select: { chatId: true, sender: true },
					}),
				),
			);
			return {
				enabled: mine?.chatId === chatId && mine.sender === peer.id,
				allowed: theirs?.chatId === chatId && theirs.sender === own.id,
			};
		}),
	bind: protectedProcedure
		.input(chat.extend({ enabled: z.boolean() }))
		.mutation(async ({ ctx, input: { chatId, enabled } }) => {
			const userId = ctx.session.user.id;
			if (!enabled) {
				await prisma.photoWidget.deleteMany({ where: { userId, chatId } });
				return;
			}
			const { peer } = await activePair(ctx, chatId);
			const data = { chatId, sender: peer.id, photo: null };
			await prisma.photoWidget.upsert({
				where: { userId },
				create: { userId, ...data },
				update: data,
			});
		}),
	sendPhoto: protectedProcedure
		.input(chat.extend({ photo }))
		.mutation(async ({ ctx, input: { chatId, photo } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			const result = await prisma.photoWidget.updateMany({
				where: { userId: peer.userId, chatId, sender: own.id },
				data: { photo: await jpeg(photo) },
			});
			if (!result.count)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Your partner needs to enable this widget first.",
				});
			notify(peer.userId, chatId, "", true);
		}),
	latest: protectedProcedure
		.input(chat)
		.query(async ({ ctx, input: { chatId } }) => {
			const { own, peer } = await activePair(ctx, chatId);
			return prisma.photoWidget.findFirst({
				where: { userId: own.userId, chatId, sender: peer.id },
				select: { userId: true, photo: true },
			});
		}),
});
