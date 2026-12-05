export const chatThemes = [
	"wave",
	"ocean",
	"lavender",
	"rose",
	"ember",
	"midnight",
	"matcha",
	"neon",
] as const;
export const chatWallpapers = [
	"plain",
	"tide",
	"dusk",
	"sand",
	"aurora",
	"clay",
	"moss",
	"ink",
] as const;
export const quickEmojiChoices = {
	"👍": "Thumbs up",
	"❤️": "Heart",
	"😂": "Laugh",
	"🔥": "Fire",
	"✨": "Sparkles",
	"🙌": "Hands up",
} as const;

export type ChatTheme = (typeof chatThemes)[number];
export type ChatWallpaper = (typeof chatWallpapers)[number];
export type QuickEmoji = keyof typeof quickEmojiChoices;
export type ChatPreference = {
	pinned: boolean;
	muted: boolean;
	theme?: ChatTheme;
	wallpaper?: ChatWallpaper;
	quickEmoji?: QuickEmoji;
	hideQuickEmoji?: boolean;
	sendOnEnter?: boolean;
};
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
				.filter(
					([, value]) =>
						value && typeof value === "object" && !Array.isArray(value),
				)
				.map(([id, value]) => {
					const theme = chatThemes.find((choice) => choice === value.theme);
					const wallpaper = chatWallpapers.find(
						(choice) => choice === value.wallpaper,
					);
					const quickEmoji =
						typeof value.quickEmoji === "string" &&
						Object.hasOwn(quickEmojiChoices, value.quickEmoji)
							? (value.quickEmoji as QuickEmoji)
							: undefined;
					return [
						id,
						{
							pinned: value.pinned === true,
							muted: value.muted === true,
							...(theme && { theme }),
							...(wallpaper && { wallpaper }),
							...(quickEmoji && { quickEmoji }),
							...(value.hideQuickEmoji === true && { hideQuickEmoji: true }),
							...(value.sendOnEnter === true && { sendOnEnter: true }),
						},
					];
				}),
		);
	} catch {
		return {};
	}
}
