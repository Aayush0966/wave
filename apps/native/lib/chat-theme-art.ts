import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";

type SceneArt = {
	/** Painted scenes ship artwork; generated ones draw a glow over the theme colour. */
	source: number | null;
	/** Glow colours for generated scenes: centre, then edge. */
	glow?: readonly [string, string];
	motion: string;
	particle:
		| "petal"
		| "comet"
		| "rain"
		| "lantern"
		| "dust"
		| "searchlight"
		| "warp"
		| "code"
		| "neon"
		| "firefly"
		| null;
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
	cinema: {
		source: require("../assets/chat-themes/cinema.webp"),
		motion: "Projector flicker",
		particle: "dust",
		light: "#FFD9A0",
		drift: 40,
		rise: 60,
		duration: 18_000,
	},
	skyline: {
		source: require("../assets/chat-themes/skyline.webp"),
		motion: "Sweeping searchlights",
		particle: "searchlight",
		light: "#FFF1C9",
		drift: 0,
		rise: 0,
		duration: 14_000,
	},
	hyperspace: {
		source: null,
		glow: ["#1B2E6B", "#03040C"],
		motion: "Jump to lightspeed",
		particle: "warp",
		light: "#CFE4FF",
		drift: 0,
		rise: 0,
		duration: 6_000,
	},
	"digital-rain": {
		source: null,
		glow: ["#063218", "#010A04"],
		motion: "Falling code",
		particle: "code",
		light: "#5CFF8F",
		drift: 0,
		rise: 0,
		duration: 9_000,
	},
	arcade: {
		source: require("../assets/chat-themes/arcade.webp"),
		motion: "Neon glow",
		particle: "neon",
		light: "#FF6FD8",
		drift: 0,
		rise: 0,
		duration: 8_000,
	},
	enchanted: {
		source: require("../assets/chat-themes/enchanted.webp"),
		motion: "Glowing fireflies",
		particle: "firefly",
		light: "#E4FF8A",
		drift: 0,
		rise: 0,
		duration: 20_000,
	},
};
