import { type MessageFull, prisma } from "@wave/db";
import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { broadcast, chatChannel, notifyChatList } from "./chat-events";
import type { Context } from "./context";
import { pusherServer } from "./pusher-server";

async function markDeliveredIfPeerOnline(ctx: Context, message: MessageFull) {
	try {
		const res = await pusherServer.get({
			path: `/channels/${chatChannel(message.chatId)}/users`,
		});
		if (!res.ok) return false;
		const json = (await res.json()) as { users?: { id: string }[] };
		const peerOnline = (json.users ?? []).some(
			(member) => member.id !== message.senderId,
		);
		if (!peerOnline) return false;
		const updated = await ctx.repos.message.markMessageDelivered(message.id);
		if (updated) {
			await broadcast(chatChannel(message.chatId), "messages-delivered", {
				chatId: message.chatId,
				messageIds: [message.id],
			});
		}
		return updated;
	} catch {
		return false;
	}
}

export type PushDispatchItem = {
	token: string;
	userId: string;
	title: string;
	body: string;
	data: Record<string, unknown>;
	/** Unread total for the app icon. */
	badge?: number;
	channelId?: string;
	silent?: boolean;
	ttl?: number;
};

/** Messages from other people this user has not seen, across every conversation. */
export function unreadTotal(userId: string) {
	return prisma.message.count({
		where: {
			chat: {
				chatParticipants: { some: { userId, removedAt: null } },
			},
			sender: { userId: { not: userId } },
			deletedBy: {
				none: {
					OR: [
						{ deleteType: "EVERYONE" },
						{ deleteType: "SELF", chatParticipant: { userId } },
					],
				},
			},
			seenBy: { none: { chatParticipant: { userId } } },
		},
	});
}

export async function sendExpoPush(
	items: PushDispatchItem[],
	refId: string,
): Promise<{ ok: boolean; error?: string; ticketIds?: string[] }> {
	if (!items.length) return { ok: true };
	let lastError: string | undefined;
	const ticketIds: string[] = [];
	for (let i = 0; i < items.length; i += 100) {
		const batch = items.slice(i, i + 100);
		const request: RequestInit = {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(process.env.EXPO_ACCESS_TOKEN && {
					Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}`,
				}),
			},
			body: JSON.stringify(
				batch.map(
					({ token, title, body, data, badge, channelId, ttl, silent }) => ({
						to: token,
						priority: "high",
						ttl: ttl ?? 2419200,
						...(silent
							? {}
							: {
									title,
									body,
									...(badge !== undefined && { badge }),
									sound: "default",
									channelId: channelId ?? "messages",
								}),
						data,
					}),
				),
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
			data?: {
				status: string;
				id?: string;
				message?: string;
				details?: { error?: string };
			}[];
			errors?: { code?: string; message?: string }[];
		} | null;
		if (
			!response.ok ||
			!Array.isArray(result?.data) ||
			result.data.length !== batch.length
		) {
			const codes = result?.errors?.map(({ code }) => code);
			lastError =
				result?.errors?.[0]?.message ||
				`Expo push service returned HTTP ${response.status}`;
			console.error("Expo push request failed", {
				refId,
				status: response.status,
				codes,
			});
			continue;
		}
		const { data } = result;
		// TEMP-DIAG: keep the ticket ids so the delivery receipt can be checked.
		for (const ticket of data) {
			console.log("[push-diag]", refId, "ticket", {
				status: ticket.status,
				id: ticket.id ?? null,
				error: ticket.details?.error ?? ticket.message ?? null,
			});
			if (ticket.id) ticketIds.push(ticket.id);
		}
		const invalid = batch
			.filter(
				(_, index) => data[index]?.details?.error === "DeviceNotRegistered",
			)
			.map((d) => d.token);
		if (invalid.length)
			await prisma.pushDevice.deleteMany({ where: { token: { in: invalid } } });
		const declined = data.filter((ticket) => ticket.status === "error");
		if (declined.length) {
			lastError =
				declined[0]?.message ||
				declined[0]?.details?.error ||
				"Push notification was declined by Expo.";
			console.error("Expo declined push notifications", {
				refId,
				codes: declined.map(
					(ticket) => ticket.details?.error ?? "UnknownError",
				),
			});
		}
	}
	return lastError
		? { ok: false, error: lastError, ticketIds }
		: { ok: true, ticketIds };
}

/**
 * TEMP-DIAG (Dec 2026): a push ticket only means Expo queued the message.
 * Fetch the delivery receipt and log what actually happened to it.
 * Remove with the knock tracing.
 */
export async function logExpoPushReceipts(
	refId: string,
	ticketIds: string[],
): Promise<void> {
	if (!ticketIds.length) {
		console.log("[push-diag]", refId, "receipt: no tickets to check");
		return;
	}
	try {
		const response = await fetch(
			"https://exp.host/--/api/v2/push/getReceipts",
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					...(process.env.EXPO_ACCESS_TOKEN && {
						Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}`,
					}),
				},
				body: JSON.stringify({ ids: ticketIds }),
				signal: AbortSignal.timeout(10000),
			},
		);
		const result = (await response.json().catch(() => null)) as {
			data?: Record<
				string,
				{ status: string; message?: string; details?: { error?: string } }
			>;
			errors?: { code?: string; message?: string }[];
		} | null;
		console.log("[push-diag]", refId, "receipts", {
			http: response.status,
			receipts: result?.data ?? null,
			errors: result?.errors ?? null,
		});
	} catch (error) {
		console.error("[push-diag]", refId, "receipt check failed", error);
	}
}

async function sendPush(message: MessageFull, senderId: string) {
	// Theme and nickname notices show in the chat, not as a buzz on the phone.
	if (message.messageType === "SYSTEM") return;
	const [devices, sender] = await Promise.all([
		prisma.pushDevice.findMany({
			where: {
				NOT: { mutedChatIds: { has: message.chatId } },
				session: {
					expiresAt: { gt: new Date() },
					user: {
						id: { not: senderId },
						chatParticipants: { some: { chatId: message.chatId } },
						blockedUsers: { none: { blockedId: senderId } },
						blockedBy: { none: { blockerId: senderId } },
					},
				},
			},
			select: {
				token: true,
				session: { select: { userId: true } },
			},
		}),
		prisma.user.findUnique({
			where: { id: senderId },
			select: { name: true },
		}),
	]);
	if (!devices.length) return;
	const recipients = [...new Set(devices.map(({ session }) => session.userId))];
	// Each person sees the sender under the nickname they chose, with their own unread count.
	const [nicknames, badges] = await Promise.all([
		prisma.nickname.findMany({
			where: { ownerId: { in: recipients }, targetId: senderId },
			select: { ownerId: true, nickname: true },
		}),
		Promise.all(
			recipients.map(
				async (userId) => [userId, await unreadTotal(userId)] as const,
			),
		),
	]);
	const nicknameOf = new Map(
		nicknames.map((row) => [row.ownerId, row.nickname]),
	);
	const badgeOf = new Map(badges);
	const title = sender?.name?.trim() || "Wave";
	const preview =
		message.content?.trim() ||
		mediaLabel(message.messageType) ||
		"You have a new message.";
	const body = preview.length > 180 ? `${preview.slice(0, 177)}…` : preview;
	await sendExpoPush(
		devices.map(({ token, session }) => ({
			token,
			userId: session.userId,
			title: nicknameOf.get(session.userId) || title,
			badge: badgeOf.get(session.userId),
			body,
			data: {
				chatId: message.chatId,
				messageId: message.id,
				userId: session.userId,
			},
		})),
		message.id,
	);
}

export async function sendCallPush(
	peerUserId: string,
	chatId: string,
	callerName: string,
	kind: "voice" | "video",
) {
	const devices = await prisma.pushDevice.findMany({
		where: {
			NOT: { mutedChatIds: { has: chatId } },
			session: {
				expiresAt: { gt: new Date() },
				userId: peerUserId,
			},
		},
		select: {
			token: true,
			session: { select: { userId: true } },
		},
	});
	if (!devices.length) return;
	await sendExpoPush(
		devices.map(({ token, session }) => ({
			token,
			userId: session.userId,
			title: callerName || "Wave",
			body: kind === "video" ? "Incoming video call…" : "Incoming voice call…",
			data: {
				chatId,
				userId: session.userId,
				type: "call",
			},
		})),
		`call:${chatId}`,
	);
}

export async function announceMessage(
	ctx: Context,
	message: MessageFull,
	senderUserId: string,
) {
	await Promise.all([
		broadcast(chatChannel(message.chatId), "new-message", message).then(
			async () => {
				await Promise.all([
					notifyChatList(ctx, message.chatId),
					markDeliveredIfPeerOnline(ctx, message),
				]);
			},
		),
		sendPush(message, senderUserId).catch((error: unknown) =>
			console.error(
				"Could not deliver message push notification",
				error instanceof Error ? error.message : "Unknown error",
			),
		),
	]);
}

/** "Maya · 🏠 Arrived at Home", sent to the person they share their location with. */
export async function sendLocationAlert({
	chatId,
	ownerId,
	recipientId,
	body,
}: {
	chatId: string;
	ownerId: string;
	recipientId: string;
	body: string;
}) {
	const [devices, owner, nickname] = await Promise.all([
		prisma.pushDevice.findMany({
			where: {
				NOT: { mutedChatIds: { has: chatId } },
				session: { expiresAt: { gt: new Date() }, userId: recipientId },
			},
			select: {
				token: true,
				session: { select: { userId: true } },
			},
		}),
		prisma.user.findUnique({ where: { id: ownerId }, select: { name: true } }),
		prisma.nickname.findUnique({
			where: { ownerId_targetId: { ownerId: recipientId, targetId: ownerId } },
			select: { nickname: true },
		}),
	]);
	if (!devices.length) return;
	await sendExpoPush(
		devices.map(({ token, session }) => ({
			token,
			userId: session.userId,
			title: nickname?.nickname || owner?.name || "Wave",
			body,
			data: { chatId, userId: session.userId, type: "location" },
		})),
		`location:${chatId}:${ownerId}`,
	);
}
