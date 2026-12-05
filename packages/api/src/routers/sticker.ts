import { TRPCError } from "@trpc/server";
import { MAX_STICKERS, sendStickerSchema } from "@wave/db";
import { after } from "next/server";
import { z } from "zod";
import { requireChatCanSend } from "../chat-access";
import { announceMessage } from "../message-notifications";
import { deleteSticker } from "../sticker-storage";
import { protectedProcedure, router } from "../trpc";

export const sticker = router({
	list: protectedProcedure.query(({ ctx }) =>
		ctx.repos.sticker.list(ctx.session.user.id),
	),
	remove: protectedProcedure
		.input(z.object({ id: z.string().min(1) }))
		.mutation(async ({ input, ctx }) => {
			const removed = await ctx.repos.sticker.remove(
				input.id,
				ctx.session.user.id,
			);
			if (!removed) throw new TRPCError({ code: "NOT_FOUND" });
			// Stickers already sent stay readable in their conversations.
			if (!(await ctx.repos.sticker.isReferenced(removed.imageUrl)))
				after(() => deleteSticker(removed.imageUrl));
			return { id: input.id };
		}),
	/** Adds a sticker someone sent to your own library. */
	saveFromMessage: protectedProcedure
		.input(z.object({ messageId: z.string().min(1) }))
		.mutation(async ({ input, ctx }) => {
			const attachment = await ctx.repos.sticker.findSendableAttachment(
				input.messageId,
				ctx.session.user.id,
			);
			if (!attachment) throw new TRPCError({ code: "NOT_FOUND" });
			if ((await ctx.repos.sticker.count(ctx.session.user.id)) >= MAX_STICKERS)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Your library holds up to ${MAX_STICKERS} stickers. Remove one to add more.`,
				});
			return ctx.repos.sticker.save(
				ctx.session.user.id,
				attachment.attachmentUrl,
			);
		}),
	send: protectedProcedure
		.input(sendStickerSchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatCanSend(ctx, input.chatId);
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
			const owned = await ctx.repos.sticker.getOwned(
				input.stickerId,
				ctx.session.user.id,
			);
			if (!owned)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "That sticker is no longer in your library.",
				});
			if (
				input.replyToId &&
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
			const { message, created } = await ctx.repos.message.createIdempotent({
				chatId: input.chatId,
				senderId: participant.id,
				content: null,
				messageType: "STICKER",
				clientMessageId: input.clientMessageId,
				replyToId: input.replyToId,
				attachmentUrl: owned.imageUrl,
			});
			if (created)
				after(() => announceMessage(ctx, message, ctx.session.user.id));
			return message;
		}),
});
