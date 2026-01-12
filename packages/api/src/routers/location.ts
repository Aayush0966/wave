import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { prisma } from "@wave/db";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc";

const chat = z.object({ chatId: z.string().min(1) });
// The installation keeps the upload key in its keychain. Store only its digest.
const device = z.object({
	uploadKey: z
		.uuid()
		.transform((key) => createHash("sha256").update(key).digest("hex")),
});
const point = z.object({
	latitude: z.number().min(-90).max(90),
	longitude: z.number().min(-180).max(180),
	sampledAt: z.iso
		.datetime()
		.transform((value) => new Date(value))
		.refine(
			(date) => date.getTime() <= Date.now() + 60_000,
			"Invalid sample time",
		),
});
const active = () => ({
	OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
});

async function recipient(
	db: Pick<typeof prisma, "chatParticipant" | "userBlock">,
	chatId: string,
	userId: string,
) {
	const members = await db.chatParticipant.findMany({
		where: { chatId, chat: { deletedAt: null } },
		select: { userId: true },
	});
	const other = members.find((member) => member.userId !== userId);
	if (
		members.length !== 2 ||
		!other ||
		!members.some((m) => m.userId === userId)
	)
		throw new TRPCError({ code: "NOT_FOUND" });
	const blocked = await db.userBlock.findFirst({
		where: {
			OR: [
				{ blockerId: userId, blockedId: other.userId },
				{ blockerId: other.userId, blockedId: userId },
			],
		},
	});
	if (blocked)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Location sharing is unavailable in this conversation.",
		});
	return other.userId;
}

// Clamp to the last day of the target month (e.g. January 31 to February 28).
export function oneMonthFrom(now: Date) {
	const end = new Date(now);
	end.setUTCMonth(end.getUTCMonth() + 2, 0);
	end.setUTCDate(Math.min(now.getUTCDate(), end.getUTCDate()));
	return end;
}

export const location = router({
	status: protectedProcedure
		.input(chat)
		.query(async ({ input: { chatId }, ctx }) => {
			const userId = ctx.session.user.id;
			const peer = await recipient(prisma, chatId, userId);
			const shares = await prisma.liveLocation.findMany({
				where: {
					chatId,
					...active(),
					AND: [
						{
							OR: [
								{ ownerId: userId, recipientId: peer },
								{ ownerId: peer, recipientId: userId },
							],
						},
					],
				},
				select: {
					ownerId: true,
					expiresAt: true,
					latitude: true,
					longitude: true,
					sampledAt: true,
				},
			});
			const own = shares.find((s) => s.ownerId === userId);
			return {
				own: own ? { expiresAt: own.expiresAt } : null,
				peer: shares.find((s) => s.ownerId === peer) ?? null,
			};
		}),
	start: protectedProcedure
		.input(
			chat
				.extend(device.shape)
				.extend(point.shape)
				.extend({
					duration: z.enum(["month", "forever"]),
				}),
		)
		.mutation(async ({ ctx, input }) => {
			const ownerId = ctx.session.user.id;
			const { chatId, duration, uploadKey, ...sample } = input;
			await prisma.$transaction(
				async (tx) => {
					const recipientId = await recipient(tx, chatId, ownerId);
					const data = {
						recipientId,
						deviceKeyHash: uploadKey,
						...sample,
						expiresAt: duration === "month" ? oneMonthFrom(new Date()) : null,
					};
					await tx.liveLocation.upsert({
						where: { chatId_ownerId: { chatId, ownerId } },
						create: { chatId, ownerId, ...data },
						update: data,
					});
				},
				{ isolationLevel: "Serializable" },
			);
		}),
	stop: protectedProcedure.input(chat).mutation(async ({ ctx, input }) => {
		await prisma.liveLocation.deleteMany({
			where: { ...input, ownerId: ctx.session.user.id },
		});
	}),
	deviceActive: protectedProcedure.input(device).mutation(
		async ({ ctx, input }) =>
			!!(await prisma.liveLocation.findFirst({
				where: {
					deviceKeyHash: input.uploadKey,
					ownerId: ctx.session.user.id,
					...active(),
				},
				select: { chatId: true },
			})),
	),
	stopDevice: protectedProcedure
		.input(device)
		.mutation(async ({ ctx, input }) => {
			await prisma.liveLocation.deleteMany({
				where: { deviceKeyHash: input.uploadKey, ownerId: ctx.session.user.id },
			});
		}),
	// This capability can only publish a newer fix on an existing, unexpired grant.
	publish: publicProcedure
		.input(device.extend(point.shape))
		.mutation(async ({ input }) => {
			const { uploadKey, ...sample } = input;
			const where = { deviceKeyHash: uploadKey, ...active() };
			const result = await prisma.liveLocation.updateMany({
				where: { ...where, sampledAt: { lt: sample.sampledAt } },
				data: sample,
			});
			return (
				!!result.count ||
				!!(await prisma.liveLocation.findFirst({
					where,
					select: { chatId: true },
				}))
			);
		}),
});
