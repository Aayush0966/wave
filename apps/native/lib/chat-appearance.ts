import type { ChatTheme, ChatWallpaper } from "@wave/state";
import { createContext, useContext } from "react";
import { palette, useTheme } from "./theme";

export const ChatThemeContext = createContext<ChatTheme>("wave");

export const themeNames: Record<ChatTheme, string> = {
	wave: "Wave",
	ocean: "Ocean",
	lavender: "Lavender",
	rose: "Rose",
	ember: "Ember",
	midnight: "Midnight",
	matcha: "Matcha",
	neon: "Neon",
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
