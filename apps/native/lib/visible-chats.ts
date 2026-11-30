import type { Chat, ChatPreferences } from "@wave/state";

export function getVisibleChats(
	chats: readonly Chat[],
	preferences: ChatPreferences,
	search: string,
	unreadOnly: boolean,
	name: string,
) {
	const term = search.trim().toLocaleLowerCase();
	return chats
		.filter(
			(chat) =>
				(!unreadOnly || chat.unseenMessageCount > 0) &&
				(!term ||
					[chat.title, chat.name || name, chat.lastMessage].some((value) =>
						value.toLocaleLowerCase().includes(term),
					)),
		)
		.sort(
			(a, b) =>
				Number(!!preferences[b.id]?.pinned) -
				Number(!!preferences[a.id]?.pinned),
		);
}
