import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";

type SceneArt = {
	source: number;
	motion: string;
	particle: "petal" | "comet" | "rain" | "lantern" | null;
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
	"rain-on-glass": {
		source: require("../assets/chat-themes/rain-on-glass.webp"),
		motion: "Rain trails",
		particle: "rain",
		light: "#B9ECE6",
		drift: -83,
		rise: 0,
		duration: 12_000,
	},
	"paper-lanterns": {
		source: require("../assets/chat-themes/paper-lanterns.webp"),
		motion: "Drifting lanterns",
		particle: "lantern",
		light: "#FFBA82",
		drift: 32,
		rise: 0,
		duration: 26_000,
	},
	"tidal-glass": {
		source: require("../assets/chat-themes/tidal-glass.webp"),
		motion: "Rippling light",
		particle: null,
		light: "#A7EDE8",
		drift: 0,
		rise: 0,
		duration: 19_000,
	},
};
