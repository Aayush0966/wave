import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { prisma } from "@wave/db";
import { after } from "next/server";
import { z } from "zod";
import {
	deleteProfilePhoto,
	maxProfilePhotoBytes,
	profilePhotoUrl,
	writeProfilePhoto,
} from "../profile-photo";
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
			const user = await ctx.repos.user.getById(input.id);
			if (!user) {
				throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
			}
			return user;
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
