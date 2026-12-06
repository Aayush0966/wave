import { TRPCError } from "@trpc/server";
import {
	MAX_SCHEDULED_PER_CHAT,
	scheduleMessageSchema,
	updateScheduledMessageSchema,
} from "@wave/db";
import { after } from "next/server";
import { z } from "zod";
import { requireChatCanSend, requireChatParticipant } from "../chat-access";
import { broadcast, userChannel } from "../chat-events";
import { releaseDueMessages, runAnnouncements } from "../scheduled-messages";
import { protectedProcedure, router } from "../trpc";

const byId = z.object({ id: z.string().min(1) });

export const schedule = router({
	list: protectedProcedure
		.input(z.object({ chatId: z.string().min(1) }))
		.query(async ({ input, ctx }) => {
			const participant = await requireChatParticipant(ctx, input.chatId);
			return ctx.repos.schedule.listForSender(input.chatId, participant.id);
		}),
	create: protectedProcedure
		.input(scheduleMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const participant = await requireChatCanSend(ctx, input.chatId);
			if (
				(await ctx.repos.schedule.countForSender(
					input.chatId,
					participant.id,
				)) >= MAX_SCHEDULED_PER_CHAT
			)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `You can schedule up to ${MAX_SCHEDULED_PER_CHAT} messages in a conversation.`,
				});
			const saved = await ctx.repos.schedule.create({
				chatId: input.chatId,
				senderId: participant.id,
				content: input.content,
				clientMessageId: input.clientMessageId,
				sendAt: new Date(input.sendAt),
			});
			await broadcast(userChannel(ctx.session.user.id), "scheduled-updated", {
				chatId: input.chatId,
			});
			return saved;
		}),
	update: protectedProcedure
		.input(updateScheduledMessageSchema)
		.mutation(async ({ input, ctx }) => {
			const existing = await ctx.repos.schedule.findForUser(
				input.id,
				ctx.session.user.id,
			);
			if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
			const updated = await ctx.repos.schedule.update(
				input.id,
				existing.senderId,
				{
					content: input.content,
					sendAt: input.sendAt ? new Date(input.sendAt) : undefined,
				},
			);
			if (!updated)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "This message was already sent.",
				});
			await broadcast(userChannel(ctx.session.user.id), "scheduled-updated", {
				chatId: existing.chatId,
			});
			return updated;
		}),
	cancel: protectedProcedure.input(byId).mutation(async ({ input, ctx }) => {
		const existing = await ctx.repos.schedule.findForUser(
			input.id,
			ctx.session.user.id,
		);
		if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
		await ctx.repos.schedule.remove(input.id, existing.senderId);
		await broadcast(userChannel(ctx.session.user.id), "scheduled-updated", {
			chatId: existing.chatId,
		});
		return { id: input.id, chatId: existing.chatId };
	}),
	sendNow: protectedProcedure.input(byId).mutation(async ({ input, ctx }) => {
		const existing = await ctx.repos.schedule.findForUser(
			input.id,
			ctx.session.user.id,
		);
		if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
		await requireChatCanSend(ctx, existing.chatId);
		await ctx.repos.schedule.update(input.id, existing.senderId, {
			sendAt: new Date(),
		});
		const announcements = await releaseDueMessages(ctx, { ids: [input.id] });
		after(() => runAnnouncements(announcements));
		return { id: input.id, chatId: existing.chatId };
	}),
});
