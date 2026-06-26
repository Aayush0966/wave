import {
	type AnimatedChatTheme,
	isAnimatedChatTheme,
} from "@wave/db/schemas/chat-themes";
import { type ChatTheme, type ChatWallpaper, chatThemes } from "@wave/state";
import { useMemo } from "react";
import { useColorScheme } from "react-native";
import { useTheme } from "./theme";
import { type Palette, palette } from "./theme-colors";

const sceneColors: Record<
	AnimatedChatTheme,
	readonly [string, string, string, string, string]
> = {
	cinema: ["#180D0E", "#271517", "#FFB67A", "#FFB67A", "#3B1B10"],
	skyline: ["#0A1821", "#102633", "#78D5F2", "#B7E8F8", "#122D3A"],
	afterglow: ["#1F101A", "#321C2B", "#FFB0CA", "#FFA7C9", "#4B1931"],
	orbit: ["#0B1024", "#171E3C", "#BFBBFF", "#C9C3FF", "#27204B"],
	enchanted: ["#0C1C15", "#152E23", "#A9ECC5", "#9DE8B7", "#183A27"],
	arcade: ["#180D27", "#291638", "#F6A5F7", "#F7B3FF", "#3F194B"],
};

const themeColors = {
	ocean: {
		light: ["#2563EB", "#DBEAFE", "#1E40AF", "#1D4ED8", "#FFFFFF"],
		dark: ["#93C5FD", "#192F54", "#BFDBFE", "#93C5FD", "#10234B"],
	},
	lavender: {
		light: ["#7C3AED", "#EDE9FE", "#5B21B6", "#6D28D9", "#FFFFFF"],
		dark: ["#C4B5FD", "#30234A", "#DDD6FE", "#C4B5FD", "#241447"],
	},
	rose: {
		light: ["#BE185D", "#FCE7F3", "#9D174D", "#BE185D", "#FFFFFF"],
		dark: ["#F9A8D4", "#452036", "#FBCFE8", "#F9A8D4", "#40122D"],
	},
	ember: {
		light: ["#C2410C", "#FFEDD5", "#9A3412", "#9A3412", "#FFFFFF"],
		dark: ["#FDBA74", "#492410", "#FED7AA", "#FDBA74", "#431407"],
	},
	midnight: {
		light: ["#4338CA", "#E0E7FF", "#312E81", "#312E81", "#FFFFFF"],
		dark: ["#A5B4FC", "#232852", "#C7D2FE", "#A5B4FC", "#1E1B4B"],
	},
	matcha: {
		light: ["#4D7C0F", "#ECFCCB", "#365314", "#3F6212", "#FFFFFF"],
		dark: ["#BEF264", "#27370E", "#D9F99D", "#BEF264", "#243509"],
	},
	neon: {
		light: ["#A21CAF", "#FAE8FF", "#86198F", "#86198F", "#FFFFFF"],
		dark: ["#F0ABFC", "#421748", "#F5D0FE", "#F0ABFC", "#38043E"],
	},
} as const;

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
	const mode = dark ? "dark" : "light";
	const base = palette[mode];
	if (theme === "wave") return base;
	const [accent, accentSoft, accentInk, bubbleOwn, bubbleOwnForeground] =
		themeColors[theme][mode];
	return {
		...base,
		accent,
		accentSoft,
		accentInk,
		bubbleOwn,
		bubbleOwnForeground,
	};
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
