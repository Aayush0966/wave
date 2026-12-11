import {
	type AnimatedChatTheme,
	isAnimatedChatTheme,
} from "@wave/db/schemas/chat-themes";
import {
	type ChatPreference,
	type ChatTheme,
	type ChatWallpaper,
	chatThemes,
	chatWallpapers,
} from "@wave/state";
import { useMemo } from "react";
import { useColorScheme } from "react-native";
import { useTheme } from "./theme";
import { type Palette, palette } from "./theme-colors";

const sceneColors: Record<
	AnimatedChatTheme,
	readonly [string, string, string, string, string]
> = {
	afterglow: ["#1F101A", "#321C2B", "#FFB0CA", "#FFA7C9", "#4B1931"],
	orbit: ["#0B1024", "#171E3C", "#BFBBFF", "#C9C3FF", "#27204B"],
	"rain-on-glass": ["#081817", "#142C28", "#ABE3CA", "#B9EFD4", "#112922"],
	"paper-lanterns": ["#25101E", "#381D30", "#F9BC95", "#FFD4AC", "#39200E"],
	"tidal-glass": ["#051824", "#10283A", "#A8DDF4", "#B7E6FF", "#0C273C"],
	cinema: ["#140608", "#2A1013", "#F2C27B", "#F5CB8A", "#3A1418"],
	skyline: ["#081A22", "#112A35", "#FFA36B", "#FFB98C", "#3A1E10"],
	hyperspace: ["#03040C", "#0E1226", "#9CC8FF", "#B4D6FF", "#13254A"],
	"digital-rain": ["#010A04", "#08180D", "#5CFF8F", "#7CFFA6", "#0A3018"],
	arcade: ["#12061F", "#21103A", "#FF6FD8", "#FF86E0", "#3B0F38"],
	enchanted: ["#061410", "#0F241C", "#C8F08F", "#D2F5A0", "#17301F"],
};

export function conversationColors(theme: ChatTheme, dark: boolean): Palette {
	if (isAnimatedChatTheme(theme)) {
		const [background, surface, accent, bubbleOwn, bubbleOwnForeground] =
			sceneColors[theme];
		return {
			...palette.dark,
			background,
			surface,
			raised: bubbleOwnForeground,
			border: "#45404C",
			muted: "#CED1DE",
			subtle: "#A8ADBD",
			accent,
			accentSoft: bubbleOwnForeground,
			accentInk: accent,
			bubbleOwn,
			bubbleOwnForeground,
		};
	}
	return palette[dark ? "dark" : "light"];
}

export function useConversationTheme(theme: ChatTheme) {
	const system = useColorScheme();
	const dark = isAnimatedChatTheme(theme) || system === "dark";
	return useMemo(
		() => ({ dark, colors: conversationColors(theme, dark) }),
		[dark, theme],
	);
}

export function resolveConversationTheme(
	shared: string | null | undefined,
	saved: ChatTheme | undefined,
) {
	return chatThemes.find((theme) => theme === shared) ?? saved ?? "wave";
}

export function resolveConversationBackground(
	chatId: string,
	background: ChatBackgroundMetadata | null | undefined,
	saved?: ChatPreference,
) {
	const shared = background
		? chatWallpapers.find((choice) => choice === background.style)
		: undefined;
	return {
		wallpaper: background ? shared : saved?.wallpaper,
		image: background ? undefined : saved?.wallpaperImage,
		thumbhash: background ? undefined : saved?.wallpaperThumbhash,
		dim: background ? (background.dim ?? undefined) : saved?.wallpaperDim,
		sharedImage:
			shared === "photo" && background?.photoId
				? chatWallpaperPhotoPath(chatId, background.photoId)
				: undefined,
	};
}

export function useConversationColors() {
	return useTheme().colors;
}

export const wallpaperNames: Record<ChatWallpaper, string> = {
	plain: "Plain",
	tide: "Tide",
	dusk: "Dusk",
	sand: "Sand",
	aurora: "Aurora",
	clay: "Clay",
	moss: "Moss",
	ink: "Ink",
	drift: "Drift",
	hearts: "Hearts",
	stars: "Stars",
	bubbles: "Bubbles",
	fireflies: "Fireflies",
	haze: "Lavender Haze",
	photo: "Photo",
};

export const wallpaperColors = {
	tide: {
		light: { base: "#EDF5F4", shape: "#DFEEEC", line: "#D2E5E3" },
		dark: { base: "#101A1B", shape: "#152426", line: "#1D3033" },
	},
	dusk: {
		light: { base: "#F3EFF8", shape: "#EAE2F5", line: "#E2D6F0" },
		dark: { base: "#18141F", shape: "#21192C", line: "#2B2139" },
	},
	sand: {
		light: { base: "#F6F0E7", shape: "#F0E6D8", line: "#EBDCC6" },
		dark: { base: "#1D1915", shape: "#292118", line: "#342A20" },
	},
	aurora: {
		light: { base: "#ECF3FF", shape: "#E0E4FC", line: "#D2CEF5" },
		dark: { base: "#111B2E", shape: "#212A48", line: "#353A66" },
	},
	clay: {
		light: { base: "#FFF2E9", shape: "#F7DFD3", line: "#F1CEBD" },
		dark: { base: "#251917", shape: "#36231F", line: "#4E3129" },
	},
	moss: {
		light: { base: "#F3F6E8", shape: "#E9EFD5", line: "#DCE5C4" },
		dark: { base: "#181F12", shape: "#25301B", line: "#36442A" },
	},
	ink: {
		light: { base: "#EEF1F5", shape: "#E1E7EE", line: "#D1D9E3" },
		dark: { base: "#10141D", shape: "#19222F", line: "#28374B" },
	},
} as const;

import {
	type ChatBackgroundMetadata,
	chatWallpaperPhotoPath,
} from "@wave/db/schemas/chat-background";
