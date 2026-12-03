import { type MessageFull, prisma } from "@wave/db";
import { broadcast, chatChannel, notifyChatList } from "./chat-events";
import type { Context } from "./context";

async function sendPush(chatId: string, messageId: string, senderId: string) {
	const devices = await prisma.pushDevice.findMany({
		where: {
			NOT: { mutedChatIds: { has: chatId } },
			session: {
				expiresAt: { gt: new Date() },
				user: {
					id: { not: senderId },
					chatParticipants: { some: { chatId } },
					blockedUsers: { none: { blockedId: senderId } },
					blockedBy: { none: { blockerId: senderId } },
				},
			},
		},
		select: { token: true, session: { select: { userId: true } } },
	});
	for (let i = 0; i < devices.length; i += 100) {
		const batch = devices.slice(i, i + 100);
		const request: RequestInit = {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(process.env.EXPO_ACCESS_TOKEN && {
					Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}`,
				}),
			},
			body: JSON.stringify(
				batch.map(({ token, session }) => ({
					to: token,
					title: "Wave",
					body: "You have a new message.",
					sound: "default",
					channelId: "messages",
					data: { chatId, messageId, userId: session.userId },
				})),
			),
		};
		const post = () =>
			fetch("https://exp.host/--/api/v2/push/send", {
				...request,
				signal: AbortSignal.timeout(10000),
			});
		let response = await post();
		if (response.status === 429 || response.status >= 500) {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			response = await post();
		}
		const result = (await response.json().catch(() => null)) as {
			data?: { status: string; details?: { error?: string } }[];
			errors?: { code?: string }[];
		} | null;
		if (!response.ok || !Array.isArray(result?.data)) {
			console.error("Expo push request failed", {
				messageId,
				status: response.status,
				codes: result?.errors?.map(({ code }) => code),
			});
			continue;
		}
		const { data } = result;
		const invalid = batch
			.filter(
				(_, index) => data[index]?.details?.error === "DeviceNotRegistered",
			)
			.map((d) => d.token);
		if (invalid.length)
			await prisma.pushDevice.deleteMany({ where: { token: { in: invalid } } });
		const declined = data.filter(
			(ticket) =>
				ticket.status === "error" &&
				ticket.details?.error !== "DeviceNotRegistered",
		);
		if (declined.length)
			console.error("Expo declined message notifications", {
				messageId,
				codes: declined.map(
					(ticket) => ticket.details?.error ?? "UnknownError",
				),
			});
	}
}

export async function announceMessage(
	ctx: Context,
	message: MessageFull,
	senderUserId: string,
) {
	await Promise.all([
		broadcast(chatChannel(message.chatId), "new-message", message).then(() =>
			notifyChatList(ctx, message.chatId),
		),
		sendPush(message.chatId, message.id, senderUserId).catch((error: unknown) =>
			console.error(
				"Could not deliver message push notification",
				error instanceof Error ? error.message : "Unknown error",
			),
		),
	]);
}
