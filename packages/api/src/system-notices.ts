import { randomUUID } from "node:crypto";
import type { Context } from "./context";
import { announceMessage } from "./message-notifications";

/**
 * Drops a notice like "Aayush changed the theme to Ocean" into the conversation, so the
 * other person sees what changed. Written as a plain sentence so every preview (chat
 * list, banners, web) shows it without special handling.
 */
export async function postSystemNotice(
	ctx: Context,
	{
		chatId,
		participantId,
		userId,
		content,
	}: { chatId: string; participantId: string; userId: string; content: string },
) {
	const { message, created } = await ctx.repos.message.createIdempotent({
		chatId,
		senderId: participantId,
		content,
		messageType: "SYSTEM",
		clientMessageId: randomUUID(),
	});
	if (created) await announceMessage(ctx, message, userId);
	return message;
}
