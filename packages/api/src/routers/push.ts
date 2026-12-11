import { prisma } from "@wave/db";
import { knockPattern } from "@wave/db/schemas/chat-play";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc";

export const push = router({
	register: protectedProcedure
		.input(
			z.object({
				token: z
					.string()
					.max(256)
					.regex(/^(Expo|Exponent)PushToken\[[^\]]+\]$/),
				mutedChatIds: z.array(z.string().min(1)).max(10000),
				knocksEnabled: z.boolean().optional(),
				knockModes: z
					.array(knockPattern)
					.max(knockPattern.options.length)
					.optional(),
			}),
		)
		.mutation(
			async ({
				ctx,
				input: { token, mutedChatIds, knocksEnabled, knockModes },
			}) => {
				const data = {
					sessionId: ctx.session.session.id,
					mutedChatIds,
					knocksEnabled: knocksEnabled ?? false,
					knockModes: knockModes ?? [],
				};
				await prisma.pushDevice.upsert({
					where: { token },
					select: { token: true },
					create: { token, ...data },
					update: data,
				});
			},
		),
});
