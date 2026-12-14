import { TRPCError } from "@trpc/server";
import { heartbeatSchema, peerActivitySchema, prisma } from "@wave/db";
import { PRESENCE_FRESH_MS } from "@wave/db/schemas/together.schemas";
import { z } from "zod";
import { requireChatParticipant } from "../chat-access";
import { broadcast, broadcastToChannels, chatChannel } from "../chat-events";
import { protectedProcedure, router } from "../trpc";

const REPLY_SAMPLE = 400;

/** The middle of how long they took to answer you, across recent back-and-forth. */
async function typicalReplySeconds(chatId: string, theirParticipantId: string) {
	const recent = await prisma.message.findMany({
		where: { chatId, messageType: { not: "CALL" } },
		orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		take: REPLY_SAMPLE,
		select: { senderId: true, createdAt: true },
	});
	recent.reverse();
	const delays: number[] = [];
	for (let index = 1; index < recent.length; index++) {
		const previous = recent[index - 1];
		const current = recent[index];
		if (
			!previous ||
			!current ||
			current.senderId !== theirParticipantId ||
			previous.senderId === theirParticipantId
		)
			continue;
		const seconds =
			(current.createdAt.getTime() - previous.createdAt.getTime()) / 1000;
		// Replies after half a day are a new conversation, not a reply.
		if (seconds >= 0 && seconds < 12 * 60 * 60) delays.push(seconds);
	}
	if (delays.length < 3) return null;
	delays.sort((a, b) => a - b);
	return Math.round(delays[Math.floor(delays.length / 2)] ?? 0);
}

export const presence = router({
	heartbeat: protectedProcedure
		.input(heartbeatSchema)
		.mutation(async ({ input, ctx }) => {
			const userId = ctx.session.user.id;
			const { previous, at } = await ctx.repos.user.heartbeat(userId, input);
			const changed =
				previous?.activeState !== input.state ||
				previous?.lastClient !== input.client;
			if (changed && previous?.showLastSeen) {
				const chatIds = await ctx.repos.chat.getChatIdsForUser(userId);
				await broadcastToChannels(chatIds.map(chatChannel), "peer-status", {
					userId,
					state: input.state,
					client: input.client,
					at: at.toISOString(),
				});
			}
			return { at };
		}),
	/** What someone is doing inside one conversation: reading it, or recording a voice note. */
	activity: protectedProcedure
		.input(peerActivitySchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			const me = await ctx.repos.user.presenceOf(ctx.session.user.id);
			if (!me?.showLastSeen) return { shared: false };
			await broadcast(chatChannel(input.chatId), "peer-activity", {
				participantId: participant.id,
				activity: input.activity,
				at: new Date().toISOString(),
			});
			return { shared: true };
		}),
	get: protectedProcedure
		.input(z.object({ userId: z.string().min(1) }))
		.query(async ({ input, ctx }) => {
			const viewerId = ctx.session.user.id;
			const shared = await ctx.repos.chat.getSharedChat(viewerId, input.userId);
			if (!shared || input.userId === viewerId)
				throw new TRPCError({ code: "NOT_FOUND" });
			if ((await ctx.repos.chat.getBlockStatus(shared.id, viewerId)).isBlocked)
				throw new TRPCError({ code: "NOT_FOUND" });
			const [them, me] = await Promise.all([
				ctx.repos.user.presenceOf(input.userId),
				ctx.repos.user.presenceOf(viewerId),
			]);
			if (!them) throw new TRPCError({ code: "NOT_FOUND" });
			const theirParticipant = shared.chatParticipants.find(
				(participant) => participant.userId === input.userId,
			);
			const replySeconds = theirParticipant
				? await typicalReplySeconds(shared.id, theirParticipant.id)
				: null;
			// Last seen is mutual: hide yours and you stop seeing everyone else's too.
			if (!them.showLastSeen || !me?.showLastSeen)
				return {
					hidden: true as const,
					reason: me?.showLastSeen ? ("theirs" as const) : ("yours" as const),
					timeZone: them.timeZone,
					typicalReplySeconds: replySeconds,
				};
			const fresh =
				!!them.lastSeenAt &&
				Date.now() - them.lastSeenAt.getTime() < PRESENCE_FRESH_MS;
			return {
				hidden: false as const,
				state: fresh ? (them.activeState ?? "active") : "offline",
				lastSeenAt: them.lastSeenAt,
				lastActiveAt: them.lastActiveAt,
				onlineSince: them.onlineSince,
				lastOpenedAt: them.lastOpenedAt,
				lastBackgroundAt: them.lastBackgroundAt,
				client: them.lastClient,
				timeZone: them.timeZone,
				typicalReplySeconds: replySeconds,
			};
		}),
	setVisibility: protectedProcedure
		.input(z.object({ showLastSeen: z.boolean() }))
		.mutation(({ input, ctx }) =>
			ctx.repos.user.setShowLastSeen(ctx.session.user.id, input.showLastSeen),
		),
});
