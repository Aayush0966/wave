import { prisma } from "@wave/db";
import { broadcast, userChannel } from "./chat-events";
import { type Context, createContext } from "./context";
import { announceMessage } from "./message-notifications";

type Filter = { chatIds?: string[]; userId?: string; ids?: string[] };

/**
 * Turns scheduled messages whose time has come into real messages.
 * Each one keeps its own send identifier, so two releases racing each other still send it once.
 * Returns the announcements to run, so request handlers can finish them after responding.
 */
export async function releaseDueMessages(
	ctx: Pick<Context, "repos">,
	filter: Filter,
) {
	const due = await ctx.repos.schedule.due(filter);
	const announcements: (() => Promise<void>)[] = [];
	for (const item of due) {
		const participant = await prisma.chatParticipant.findUnique({
			where: { id: item.senderId },
			select: { userId: true, chatId: true },
		});
		const blocked =
			!participant ||
			participant.chatId !== item.chatId ||
			(await ctx.repos.chat.getBlockStatus(item.chatId, participant.userId))
				.isBlocked;
		if (blocked || !participant) {
			// The sender can no longer message this person, so the note is dropped rather than delivered later by surprise.
			await ctx.repos.schedule.remove(item.id);
			continue;
		}
		const { message, created } = await ctx.repos.message.createIdempotent({
			chatId: item.chatId,
			senderId: item.senderId,
			content: item.content,
			messageType: "TEXT",
			clientMessageId: item.clientMessageId,
		});
		await ctx.repos.schedule.remove(item.id);
		if (!created) continue;
		announcements.push(async () => {
			const full = await createContext();
			await Promise.all([
				announceMessage(full, message, participant.userId),
				broadcast(userChannel(participant.userId), "scheduled-updated", {
					chatId: item.chatId,
				}),
			]);
		});
	}
	return announcements;
}

/** Runs every announcement, logging rather than throwing so one failure never blocks the rest. */
export async function runAnnouncements(announcements: (() => Promise<void>)[]) {
	await Promise.all(
		announcements.map((announce) =>
			announce().catch((error: unknown) =>
				console.error(
					"Could not announce a scheduled message",
					error instanceof Error ? error.message : "Unknown error",
				),
			),
		),
	);
}
