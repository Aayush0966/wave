import { memoryRangesSchema } from "@wave/db";
import { protectedProcedure, router } from "../trpc";

type MemoryItem = {
	id: string;
	content: string | null;
	messageType: string;
	createdAt: Date;
	fromMe: boolean;
	attachmentUrl: string | null;
};

const MAX_PER_GROUP = 6;

export const memory = router({
	/** "On this day" moments from earlier months and years, grouped by day and conversation. */
	list: protectedProcedure
		.input(memoryRangesSchema)
		.query(async ({ input, ctx }) => {
			const userId = ctx.session.user.id;
			const days = await ctx.repos.message.getMemories(
				userId,
				input.ranges.map(({ from, to }) => ({
					from: new Date(from),
					to: new Date(to),
				})),
			);
			const chatIds = [
				...new Set(days.flatMap((day) => day.map((item) => item.chatId))),
			];
			if (!chatIds.length) return [];
			const participants = await ctx.repos.chat.getPeers(chatIds, userId);
			const nicknames = await ctx.repos.user.nicknamesFor(
				userId,
				participants.map((peer) => peer.userId),
			);
			const peerOf = new Map(
				participants.map((peer) => [
					peer.chatId,
					{
						id: peer.userId,
						name: nicknames.get(peer.userId) || peer.name,
						image: peer.image,
					},
				]),
			);
			return days.flatMap((day, index) => {
				const label = input.ranges[index]?.label ?? "";
				const byChat = new Map<string, typeof day>();
				for (const item of day) {
					const list = byChat.get(item.chatId) ?? [];
					list.push(item);
					byChat.set(item.chatId, list);
				}
				return [...byChat.entries()].flatMap(([chatId, messages]) => {
					// Photos first, then the notes that meant the most: reacted to, or long enough to say something.
					const photos = messages.filter(
						(message) => message.messageType !== "TEXT",
					);
					const notes = messages
						.filter(
							(message) =>
								message.messageType === "TEXT" &&
								(message.content?.trim().length ?? 0) >= 12,
						)
						.sort(
							(a, b) =>
								b.reacts.length - a.reacts.length ||
								(b.content?.length ?? 0) - (a.content?.length ?? 0),
						);
					const items: MemoryItem[] = [...photos, ...notes]
						.slice(0, MAX_PER_GROUP)
						.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
						.map((message) => ({
							id: message.id,
							content: message.content,
							messageType: message.messageType,
							createdAt: message.createdAt,
							fromMe: message.sender.userId === userId,
							attachmentUrl:
								message.MessageAttachment[0]?.attachmentUrl ?? null,
						}));
					if (!items.length) return [];
					return [
						{
							key: `${label}:${chatId}`,
							label,
							chatId,
							peer: peerOf.get(chatId) ?? null,
							messageCount: messages.length,
							items,
						},
					];
				});
			});
		}),
});
