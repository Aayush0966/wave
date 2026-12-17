import { hairlineWidth } from "nativewind/theme";

const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export const darkMode = "class";
export const content = [
	"./app/**/*.{js,ts,tsx}",
	"./components/**/*.{js,ts,tsx}",
];
export const presets = [require("nativewind/preset")];
export const theme = {
	extend: {
		colors: {
			background: token("background"),
			surface: token("surface"),
			raised: token("raised"),
			border: token("border"),
			foreground: token("foreground"),
			muted: token("muted"),
			subtle: token("subtle"),
			accent: {
				DEFAULT: token("accent"),
				soft: token("accent-soft"),
				ink: token("accent-ink"),
			},
			bubble: {
				own: token("bubble-own"),
				"own-foreground": token("bubble-own-foreground"),
			},
			danger: token("danger"),
			warning: token("warning"),
		},
		fontFamily: {
			sans: ["InstrumentSans_400Regular"],
			medium: ["InstrumentSans_500Medium"],
			semibold: ["InstrumentSans_600SemiBold"],
			display: ["InstrumentSerif_400Regular"],
			"display-bold": ["InstrumentSerif_400Regular"],
		},
		borderRadius: {
			sm: "6px",
			md: "12px",
			lg: "20px",
		},
		borderWidth: {
			hairline: hairlineWidth(),
		},
	},
};
export const plugins = [];
