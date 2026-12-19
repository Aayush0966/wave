import { TRPCError } from "@trpc/server";
import { prisma } from "@wave/db";
import type { Context } from "./context";

export async function requireChatParticipant(ctx: Context, chatId: string) {
	if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
	const participant = await ctx.repos.message.getParticipant(
		chatId,
		ctx.session.user.id,
	);
	if (!participant)
		throw new TRPCError({ code: "NOT_FOUND", message: "Chat not found" });
	return participant;
}

export async function requireChatCanSend(ctx: Context, chatId: string) {
	const [participant, status] = await Promise.all([
		requireChatParticipant(ctx, chatId),
		ctx.repos.chat.getBlockStatus(chatId, ctx.session?.user.id ?? ""),
	]);
	if (status.isBlocked)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Messaging is blocked for this conversation",
		});
	return participant;
}

export async function activePair(ctx: Context, chatId: string) {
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
