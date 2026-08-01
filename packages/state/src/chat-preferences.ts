import { sharedChatThemes as chatThemes } from "@wave/db/schemas/chat-themes";

export { chatThemes };

export const chatWallpapers = [
	"plain",
	"tide",
	"dusk",
	"sand",
	"aurora",
	"clay",
	"moss",
	"ink",
	"drift",
	"hearts",
	"stars",
	"bubbles",
	"fireflies",
	"haze",
	"photo",
] as const;
/** Wallpapers that move. They hold still when the system asks for reduced motion. */
export const animatedWallpapers = [
	"drift",
	"hearts",
	"stars",
	"bubbles",
	"fireflies",
	"haze",
] as const;
export const WALLPAPER_DIM_MAX = 0.7;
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
	/** A photo saved on this device, used when the wallpaper is "photo". */
	wallpaperImage?: string;
	/** Compact preview of this conversation's exact local photo. */
	wallpaperThumbhash?: string;
	/** How much the photo is darkened behind messages, 0 to WALLPAPER_DIM_MAX. */
	wallpaperDim?: number;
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
					const wallpaperImage =
						typeof value.wallpaperImage === "string" &&
						value.wallpaperImage.length < 2048
							? value.wallpaperImage
							: undefined;
					const wallpaperThumbhash =
						wallpaperImage &&
						typeof value.wallpaperThumbhash === "string" &&
						/^[A-Za-z0-9+/]{8,96}={0,2}$/.test(value.wallpaperThumbhash)
							? value.wallpaperThumbhash
							: undefined;
					const wallpaperDim =
						typeof value.wallpaperDim === "number" &&
						Number.isFinite(value.wallpaperDim)
							? Math.min(WALLPAPER_DIM_MAX, Math.max(0, value.wallpaperDim))
							: undefined;
					return [
						id,
						{
							pinned: value.pinned === true,
							muted: value.muted === true,
							...(theme && { theme }),
							...(wallpaper && { wallpaper }),
							...(wallpaperImage && { wallpaperImage }),
							...(wallpaperThumbhash && { wallpaperThumbhash }),
							...(wallpaperDim !== undefined && { wallpaperDim }),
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
