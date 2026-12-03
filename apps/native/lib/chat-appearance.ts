import type { ChatTheme, ChatWallpaper } from "@wave/state";
import { createContext, useContext } from "react";
import { palette, useTheme } from "./theme";

export const ChatThemeContext = createContext<ChatTheme>("wave");

export const themeNames: Record<ChatTheme, string> = {
	wave: "Wave",
	ocean: "Ocean",
	lavender: "Lavender",
	rose: "Rose",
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
} as const;

export function conversationColors(theme: ChatTheme, dark: boolean) {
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

export function useConversationColors() {
	const theme = useContext(ChatThemeContext);
	const { dark } = useTheme();
	return conversationColors(theme, dark);
}

export const wallpaperNames: Record<ChatWallpaper, string> = {
	plain: "Plain",
	tide: "Tide",
	dusk: "Dusk",
	sand: "Sand",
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
} as const;
