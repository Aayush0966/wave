import { setTimeout } from "node:timers/promises";
import { prisma } from "@wave/db";
import { quietHoursSchema } from "@wave/db/schemas/quiet-hours";
import { z } from "zod";
import { sendExpoPush } from "../message-notifications";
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
				quietHours: quietHoursSchema.nullable().optional(),
			}),
		)
		.mutation(async ({ ctx, input: { token, mutedChatIds, quietHours } }) => {
			const data = {
				sessionId: ctx.session.session.id,
				mutedChatIds,
				...(quietHours !== undefined && { quietHours: quietHours ?? false }),
			};
			await prisma.pushDevice.upsert({
				where: { token },
				create: { token, ...data },
				update: data,
			});
		}),
	sendTest: protectedProcedure.mutation(async ({ ctx }) => {
		await setTimeout(5000);
		const devices = await prisma.pushDevice.findMany({
			where: {
				sessionId: ctx.session.session.id,
				session: { expiresAt: { gt: new Date() } },
			},
			select: { token: true },
		});
		if (!devices.length) {
			return {
				ok: false,
				sent: 0,
				message: "This device is not registered for push notifications yet.",
			};
		}
		const summary = await sendExpoPush(
			devices.map(({ token }) => ({
				token,
				userId: ctx.session.user.id,
				title: "Wave test notification",
				body: "Push notifications are working outside the app.",
				data: { type: "test", userId: ctx.session.user.id },
			})),
			"test-push",
		).catch((error: unknown) => {
			console.error("Test push dispatch failed", error);
			return {
				ok: false,
				error: "Wave couldn’t reach the notification service. Try again.",
			};
		});
		if (!summary.ok) {
			return {
				ok: false,
				sent: 0,
				message:
					"The notification service couldn’t deliver the test. Check device notification settings and try again.",
			};
		}
		return {
			ok: true,
			sent: devices.length,
			message:
				"Wave sent a test notification. Check your device notifications.",
		};
	}),
});
