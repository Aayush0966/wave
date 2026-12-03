import { prisma } from "@wave/db";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc";

export const push = router({
	register: protectedProcedure
		.input(
			z.object({
				token: z
					.string()
					.max(256)
					.regex(/^(Expo|Exponent)PushToken\[[a-zA-Z0-9_-]+\]$/),
				mutedChatIds: z.array(z.string().min(1)).max(10000),
			}),
		)
		.mutation(async ({ ctx, input: { token, mutedChatIds } }) => {
			const data = { sessionId: ctx.session.session.id, mutedChatIds };
			await prisma.pushDevice.upsert({
				where: { token },
				create: { token, ...data },
				update: data,
			});
		}),
});
