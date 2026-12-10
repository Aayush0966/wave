import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";

type SceneArt = {
	source: number;
	motion: string;
	particle: "petal" | "comet";
	light: string;
	drift: number;
	rise: number;
	duration: number;
};

export const chatThemeArt: Record<AnimatedChatTheme, SceneArt> = {
	afterglow: {
		source: require("../assets/chat-themes/afterglow.webp"),
		motion: "Falling petals",
		particle: "petal",
		light: "#FFA7C9",
		drift: 75,
		rise: -128,
		duration: 15_000,
	},
	orbit: {
		source: require("../assets/chat-themes/orbit.webp"),
		motion: "Passing comets",
		particle: "comet",
		light: "#CEC2FF",
		drift: -125,
		rise: -82,
		duration: 17_000,
	},
};
