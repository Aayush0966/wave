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
				// Build the device is running, so the telemetry dashboard can
				// show per-device versions. Optional: older apps don't send them.
				appVersion: z.string().min(1).max(40).optional(),
				versionCode: z.number().int().positive().optional(),
				updateId: z.string().max(64).optional(),
			}),
		)
		.mutation(
			async ({
				ctx,
				input: {
					token,
					mutedChatIds,
					knocksEnabled,
					knockModes,
					appVersion,
					versionCode,
					updateId,
				},
			}) => {
				const data = {
					sessionId: ctx.session.session.id,
					mutedChatIds,
					knocksEnabled: knocksEnabled ?? false,
					knockModes: knockModes ?? [],
					// Only overwrite the reported build when the app sent one,
					// so an older client never wipes a newer report.
					...(appVersion !== undefined ? { appVersion } : {}),
					...(versionCode !== undefined ? { versionCode } : {}),
					...(updateId !== undefined ? { updateId } : {}),
					lastSeenAt: new Date(),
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
