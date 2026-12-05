import { prisma } from "@wave/db";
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
	sendTest: protectedProcedure.mutation(async ({ ctx }) => {
		const devices = await prisma.pushDevice.findMany({
			where: { sessionId: ctx.session.session.id },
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
		);
		if (!summary.ok) {
			return {
				ok: false,
				sent: devices.length,
				message:
					summary.error ?? "Expo push service rejected the notification.",
			};
		}
		return {
			ok: true,
			sent: devices.length,
			message: "Test notification sent! Lock or background Wave to verify.",
		};
	}),
});
