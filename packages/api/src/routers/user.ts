import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { prisma, setNicknameSchema } from "@wave/db";
import { after } from "next/server";
import { z } from "zod";
import { broadcast, userChannel } from "../chat-events";
import {
	deleteProfilePhoto,
	maxProfilePhotoBytes,
	profilePhotoUrl,
	writeProfilePhoto,
} from "../profile-photo";
import { postSystemNotice } from "../system-notices";
import { protectedProcedure, router } from "../trpc";

export const user = router({
	setProfilePhoto: protectedProcedure
		.input(
			z.object({
				photo: z.base64().max(4 * Math.ceil(maxProfilePhotoBytes / 3)),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const bytes = Buffer.from(input.photo, "base64");
			if (
				bytes.length > maxProfilePhotoBytes ||
				bytes[0] !== 0xff ||
				bytes[1] !== 0xd8 ||
				bytes[2] !== 0xff
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Choose a JPEG photo under 512 KB.",
				});
			}
			const previous = await prisma.user.findUnique({
				where: { id: userId },
				select: { image: true },
			});
			if (!previous)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Profile not found",
				});
			const filename = `${randomUUID()}.jpg`;
			const image = profilePhotoUrl(userId, filename);
			await writeProfilePhoto(filename, bytes);
			try {
				const { count } = await prisma.user.updateMany({
					where: { id: userId, image: previous.image },
					data: { image },
				});
				if (!count)
					throw new TRPCError({
						code: "CONFLICT",
						message: "Your photo changed on another device. Please try again.",
					});
			} catch (error) {
				await deleteProfilePhoto(userId, image);
				throw error;
			}
			after(() => deleteProfilePhoto(userId, previous.image));
			return { image };
		}),
	me: protectedProcedure.query(async ({ ctx }) => {
		const profile = await ctx.repos.user.getCurrentProfile(ctx.session.user.id);
		if (!profile)
			throw new TRPCError({ code: "NOT_FOUND", message: "Profile not found" });
		return profile;
	}),
	getProfile: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input, ctx }) => {
			const user = await ctx.repos.user.getPublicProfile(input.id);
			if (!user) {
				throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
			}
			const nicknames = await ctx.repos.user.nicknamesFor(ctx.session.user.id, [
				user.id,
			]);
			return { ...user, nickname: nicknames.get(user.id) ?? null };
		}),

	setNickname: protectedProcedure
		.input(setNicknameSchema)
		.mutation(async ({ ctx, input }) => {
			if (input.userId === ctx.session.user.id)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Nicknames are for other people.",
				});
			if (!(await ctx.repos.user.getPublicProfile(input.userId)))
				throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
			const nickname = await ctx.repos.user.setNickname(
				ctx.session.user.id,
				input.userId,
				input.nickname || null,
			);
			await broadcast(
				userChannel(ctx.session.user.id),
				"chat-list-updated",
				{},
			);
			// Nicknames are visible to both people: leave a notice in your 1:1 chat with them.
			const shared = await ctx.repos.chat
				.getSharedChat(ctx.session.user.id, input.userId)
				.catch(() => null);
			const mine = shared?.chatParticipants.find(
				(participant) => participant.userId === ctx.session.user.id,
			);
			const target = shared?.chatParticipants.find(
				(participant) => participant.userId === input.userId,
			);
			if (shared && mine) {
				const name = ctx.session.user.name?.trim() || "Someone";
				const targetName =
					(await prisma.user
						.findUnique({ where: { id: input.userId }, select: { name: true } })
						.then((user) => user?.name?.trim())) || "them";
				await postSystemNotice(ctx, {
					chatId: shared.id,
					participantId: mine.id,
					userId: ctx.session.user.id,
					content: nickname
						? `${name} set ${targetName}'s nickname to ${nickname}`
						: `${name} cleared ${targetName}'s nickname`,
				}).catch(() => {});
				if (target)
					await broadcast(userChannel(input.userId), "chat-list-updated", {});
			}
			return { userId: input.userId, nickname };
		}),
	getByUsername: protectedProcedure
		.input(z.object({ username: z.string() }))
		.query(async ({ input, ctx }) => {
			const users = await ctx.repos.user.getByUsername(input.username);
			if (!users) {
				throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
			}
			return users;
		}),
});
