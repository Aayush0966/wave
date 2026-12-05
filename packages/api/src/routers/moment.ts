import { TRPCError } from "@trpc/server";
import {
	MAX_MOMENTS_PER_CHAT,
	removeMomentSchema,
	saveMomentSchema,
} from "@wave/db";
import { z } from "zod";
import { requireChatParticipant } from "../chat-access";
import { broadcast, chatChannel } from "../chat-events";
import { protectedProcedure, router } from "../trpc";

export const moment = router({
	list: protectedProcedure
		.input(z.object({ chatId: z.string().min(1) }))
		.query(async ({ input, ctx }) => {
			await requireChatParticipant(ctx, input.chatId);
			return ctx.repos.moment.list(input.chatId);
		}),
	save: protectedProcedure
		.input(saveMomentSchema)
		.mutation(async ({ input, ctx }) => {
			await requireChatParticipant(ctx, input.chatId);
			if (
				!input.id &&
				input.kind === "countdown" &&
				(await ctx.repos.moment.count(input.chatId)) >= MAX_MOMENTS_PER_CHAT
			)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `A conversation can keep up to ${MAX_MOMENTS_PER_CHAT} dates.`,
				});
			const saved = await ctx.repos.moment.save({
				id: input.id,
				chatId: input.chatId,
				kind: input.kind,
				title: input.title,
				emoji: input.emoji,
				date: new Date(input.date),
				createdById: ctx.session.user.id,
			});
			if (!saved) throw new TRPCError({ code: "NOT_FOUND" });
			await broadcast(chatChannel(input.chatId), "moments-updated", {
				chatId: input.chatId,
			});
			return saved;
		}),
	remove: protectedProcedure
		.input(removeMomentSchema)
		.mutation(async ({ input, ctx }) => {
			const existing = await ctx.repos.moment.findById(input.id);
			if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
			await requireChatParticipant(ctx, existing.chatId);
			await ctx.repos.moment.remove(input.id);
			await broadcast(chatChannel(existing.chatId), "moments-updated", {
				chatId: existing.chatId,
			});
			return { id: input.id, chatId: existing.chatId };
		}),
});
