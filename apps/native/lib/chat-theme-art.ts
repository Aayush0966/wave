import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";

type SceneArt = {
	source: number;
	motion: string;
	particle: "spark" | "petal" | "comet" | "pixel";
	light: string;
	drift: number;
	rise: number;
	duration: number;
};

export const chatThemeArt: Record<AnimatedChatTheme, SceneArt> = {
	cinema: {
		source: require("../assets/chat-themes/cinema.webp"),
		motion: "Projector dust",
		particle: "spark",
		light: "#FFD1A2",
		drift: 88,
		rise: 38,
		duration: 14_000,
	},
	skyline: {
		source: require("../assets/chat-themes/skyline.webp"),
		motion: "City lights",
		particle: "spark",
		light: "#ADEBFF",
		drift: 20,
		rise: 54,
		duration: 11_000,
	},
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
	enchanted: {
		source: require("../assets/chat-themes/enchanted.webp"),
		motion: "Fireflies",
		particle: "spark",
		light: "#C2FF9C",
		drift: -46,
		rise: 72,
		duration: 10_000,
	},
	arcade: {
		source: require("../assets/chat-themes/arcade.webp"),
		motion: "Neon pulse",
		particle: "pixel",
		light: "#EB9FFF",
		drift: 0,
		rise: 32,
		duration: 9_000,
	},
};
