import { TRPCError } from "@trpc/server";
import {
	browseMessagesSchema,
	createManyMessageSeenSchema,
	createMessageSchema,
	editMessageSchema,
	getMessagesByChatIdSchema,
	MAX_PINS_PER_CHAT,
	pinMessageSchema,
	searchMessagesSchema,
	setMessageReactionSchema,
	syncMessagesSchema,
	unsendMessageSchema,
} from "@wave/db";
import { after } from "next/server";
import { z } from "zod";
import { requireChatCanSend, requireChatParticipant } from "../chat-access";
import { broadcast, chatChannel, userChannel } from "../chat-events";
import type { Context } from "../context";
import { sweepDirectVideos } from "../direct-video";
import { removeMedia } from "../media-storage";
import { announceMessage } from "../message-notifications";
import { releaseDueMessages, runAnnouncements } from "../scheduled-messages";
import { protectedProcedure, router } from "../trpc";

/** Sends anything scheduled in this chat whose time has come, so a reader never waits on the background job. */
async function releaseForChat(ctx: Context, chatId: string) {
	const announcements = await releaseDueMessages(ctx, { chatIds: [chatId] });
	if (announcements.length) after(() => runAnnouncements(announcements));
}

export const message = router({
	browse: protectedProcedure
		.input(browseMessagesSchema)
		.query(({ ctx, input }) =>
			ctx.repos.message.browse(ctx.session.user.id, input),
		),
	savedStatus: protectedProcedure
		.input(z.object({ messageId: z.string().min(1) }))
		.query(({ ctx, input }) =>
			ctx.repos.message.getSavedStatus(ctx.session.user.id, input.messageId),
		),
	save: protectedProcedure
		.input(z.object({ messageId: z.string().min(1), saved: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			if (
				!(await ctx.repos.message.setSaved(
					ctx.session.user.id,
					input.messageId,
					input.saved,
				))
			)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "This message is unavailable.",
				});
			return { saved: input.saved };
		}),

	getPins: protectedProcedure
		.input(z.object({ chatId: z.string().min(1) }))
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			return ctx.repos.message.getPins(input.chatId, participant.id);
		}),
	pin: protectedProcedure
		.input(pinMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const context = await ctx.repos.message.getReactionContext(
				input.messageId,
				ctx.session.user.id,
			);
			const participant = context?.chat.chatParticipants[0];
			if (!context || !participant)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Message not found",
				});
			const result = await ctx.repos.message.setPin(
				input.messageId,
				context.chatId,
				participant.id,
				input.pinned,
			);
			if (result === "limit")
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `You can pin up to ${MAX_PINS_PER_CHAT} messages. Unpin one first.`,
				});
			await broadcast(chatChannel(context.chatId), "pins-updated", {
				chatId: context.chatId,
				messageId: input.messageId,
				pinned: input.pinned,
				byParticipantId: participant.id,
			});
			return { chatId: context.chatId, pinned: result === "pinned" };
		}),
	unsend: protectedProcedure
		.input(unsendMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const result = await ctx.repos.message.unsend(
				input.messageId,
				ctx.session.user.id,
			);
			if (!result)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Message not found",
				});
			await broadcast(
				chatChannel(result.message.chatId),
				"message-unsent",
				result.message,
			);
			if (result.message.messageType === "DRAWING")
				after(() =>
					broadcast(chatChannel(result.message.chatId), "drawing-updated", {}),
				);
			await Promise.all([
				removeMedia(result.attachmentUrls),
				result.directObjectKeys.length
					? sweepDirectVideos(result.directObjectKeys)
					: undefined,
			]).catch((error: unknown) =>
				console.error(
					"Media cleanup failed after unsend; orphan sweep will retry",
					error,
				),
			);
			return result.message;
		}),
	edit: protectedProcedure
		.input(editMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const context = await ctx.repos.message.getReactionContext(
				input.messageId,
				ctx.session.user.id,
			);
			if (!context)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Message not found",
				});
			await requireChatCanSend(ctx, context.chatId);
			const result = await ctx.repos.message.edit(
				input.messageId,
				ctx.session.user.id,
				input.content,
			);
			if (!result)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Message not found",
				});
			await broadcast(chatChannel(result.chatId), "message-edited", result);
			return result;
		}),
	hide: protectedProcedure
		.input(
			z.object({ chatId: z.string().min(1), messageId: z.string().min(1) }),
		)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			if (
				!(await ctx.repos.message.hide(
					input.messageId,
					participant.id,
					input.chatId,
				))
			)
				throw new TRPCError({ code: "NOT_FOUND" });
			const update = { chatId: input.chatId, messageId: input.messageId };
			await broadcast(
				userChannel(ctx.session.user.id),
				"message-hidden",
				update,
			);
			return update;
		}),
	setReaction: protectedProcedure
		.input(setMessageReactionSchema)
		.mutation(async ({ input, ctx }) => {
			const context = await ctx.repos.message.getReactionContext(
				input.messageId,
				ctx.session.user.id,
			);
			const participant = context?.chat.chatParticipants[0];
			if (!context || !participant)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Message not found",
				});
			await requireChatCanSend(ctx, context.chatId);
			const reaction = await ctx.repos.message.setReaction(
				input.messageId,
				participant.id,
				input.emoji,
			);
			const update = {
				messageId: input.messageId,
				reactedById: participant.id,
				reaction,
			};
			await broadcast(chatChannel(context.chatId), "message-reaction", update);
			return update;
		}),
	createMessage: protectedProcedure
		.input(createMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatCanSend(ctx, input.chatId);
			if (input.senderId !== participant.id)
				throw new TRPCError({ code: "FORBIDDEN" });
			if (!input.content)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Message cannot be empty",
				});
			// A retried reply still succeeds if its original target has since been hidden.
			if (input.replyToId) {
				const existing = await ctx.repos.message.findByClientId(
					participant.id,
					input.clientMessageId,
				);
				if (existing) {
					if (existing.chatId !== input.chatId)
						throw new TRPCError({
							code: "CONFLICT",
							message: "Send identifier already used in another chat",
						});
					return existing;
				}
				if (
					!(await ctx.repos.message.validReply(
						input.replyToId,
						input.chatId,
						participant.id,
					))
				)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "Reply target is unavailable",
					});
			}
			const { message: saved, created } =
				await ctx.repos.message.createIdempotent({
					chatId: input.chatId,
					senderId: participant.id,
					content: input.content,
					messageType: "TEXT",
					clientMessageId: input.clientMessageId,
					replyToId: input.replyToId,
				});
			if (saved.chatId !== input.chatId)
				throw new TRPCError({
					code: "CONFLICT",
					message: "Send identifier already used in another chat",
				});
			if (created)
				after(() => announceMessage(ctx, saved, ctx.session.user.id));
			return saved;
		}),
	getMessagesByChatId: protectedProcedure
		.input(getMessagesByChatIdSchema)
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			await releaseForChat(ctx, input.chatId);
			return ctx.repos.message.getMessagesByChatId(
				input.chatId,
				participant.id,
				input.cursor,
				input.limit,
			);
		}),
	sync: protectedProcedure
		.input(syncMessagesSchema)
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			await releaseForChat(ctx, input.chatId);
			return ctx.repos.message.sync(
				input.chatId,
				participant.id,
				input.since,
				input.cursor,
			);
		}),
	context: protectedProcedure
		.input(
			z.object({
				chatId: z.string().min(1),
				messageId: z.string().min(1),
				direction: z.enum(["around", "older", "newer"]).default("around"),
			}),
		)
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			return ctx.repos.message.context(
				input.chatId,
				participant.id,
				input.messageId,
				input.direction,
			);
		}),
	search: protectedProcedure
		.input(searchMessagesSchema)
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			return ctx.repos.message.search(
				input.chatId,
				participant.id,
				input.query,
				input.cursor,
			);
		}),
	typing: protectedProcedure
		.input(z.object({ chatId: z.string().min(1), typing: z.boolean() }))
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatCanSend(ctx, input.chatId);
			await broadcast(chatChannel(input.chatId), "typing", {
				participantId: participant.id,
				typing: input.typing,
				name: ctx.session.user.name,
			});
		}),
	markDelivered: protectedProcedure
		.input(z.object({ chatIds: z.array(z.string().min(1)).min(1).max(100) }))
		.mutation(async ({ input, ctx }) => {
			const delivered = await ctx.repos.message.markDelivered(
				input.chatIds,
				ctx.session.user.id,
			);
			if (!delivered.length) return { count: 0 };
			const deliveredAt = new Date().toISOString();
			const byChat = new Map<string, string[]>();
			for (const item of delivered) {
				const list = byChat.get(item.chatId) ?? [];
				list.push(item.id);
				byChat.set(item.chatId, list);
			}
			await Promise.all(
				[...byChat.entries()].map(async ([chatId, messageIds]) => {
					for (let offset = 0; offset < messageIds.length; offset += 80) {
						await broadcast(chatChannel(chatId), "messages-delivered", {
							chatId,
							messageIds: messageIds.slice(offset, offset + 80),
							deliveredAt,
						});
					}
				}),
			);
			return { count: delivered.length };
		}),
	createManyMessageSeen: protectedProcedure
		.input(createManyMessageSeenSchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			if (input.chatParticipantId && input.chatParticipantId !== participant.id)
				throw new TRPCError({ code: "FORBIDDEN" });
			const records = await ctx.repos.message.createManyMessageSeen(
				input.messageIds,
				participant.id,
				input.chatId,
			);
			if (!records)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Messages must belong to this chat",
				});
			await broadcast(chatChannel(input.chatId), "messages-seen", records);
			return records;
		}),
});
