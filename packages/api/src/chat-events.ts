import type { Context } from "./context";
import { pusherServer } from "./pusher-server";
export const chatChannel = (chatId: string) => `presence-chat-${chatId}`;
export const userChannel = (userId: string) => `private-user-${userId}`;
export async function broadcast(channel: string, event: string, data: unknown) {
	await pusherServer
		.trigger(channel, event, data)
		.catch((error: unknown) =>
			console.error(`Could not broadcast ${event}; clients will resync`, error),
		);
}

/** Sends one event to many channels, in the service's batches of 100. */
export async function broadcastToChannels(
	channels: string[],
	event: string,
	data: unknown,
) {
	for (let offset = 0; offset < channels.length; offset += 100) {
		await pusherServer
			.trigger(channels.slice(offset, offset + 100), event, data)
			.catch((error: unknown) =>
				console.error(
					`Could not broadcast ${event}; clients will resync`,
					error,
				),
			);
	}
}

export async function notifyChatList(
	ctx: Pick<Context, "repos">,
	chatId: string,
) {
	const users = await ctx.repos.chat.getParticipantUserIds(chatId);
	await Promise.all(
		users.map((userId) =>
			broadcast(userChannel(userId), "chat-list-updated", {}),
		),
	);
}
