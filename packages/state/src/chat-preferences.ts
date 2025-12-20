export type ChatPreference = { pinned: boolean; muted: boolean };
export type ChatPreferences = Record<string, ChatPreference>;
export const chatPreferenceKey = (userId: string) =>
	`wave-chat-preferences:${userId}`;
export function parseChatPreferences(raw: string | null): ChatPreferences {
	try {
		const parsed: unknown = JSON.parse(raw ?? "{}");
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
			return {};
		return Object.fromEntries(
			Object.entries(parsed)
				.filter(([, value]) => value && typeof value === "object")
				.map(([id, value]) => [
					id,
					{ pinned: value.pinned === true, muted: value.muted === true },
				]),
		);
	} catch {
		return {};
	}
}
