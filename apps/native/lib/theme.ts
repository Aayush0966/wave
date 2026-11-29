import { useColorScheme } from "nativewind";

/** JS mirror of the tokens in global.css, for APIs that cannot take a className (icons, blur, placeholders). */
export const palette = {
	light: {
		background: "#F6F7F6",
		surface: "#FFFFFF",
		raised: "#ECF0EE",
		border: "#DFE4E1",
		foreground: "#0E1113",
		muted: "#5F6B66",
		subtle: "#929C97",
		accent: "#059669",
		accentSoft: "#D1FAE5",
		accentInk: "#065F46",
		bubbleOwn: "#047857",
		bubbleOwnForeground: "#FFFFFF",
		danger: "#DC2626",
		warning: "#B45309",
		seen: "#A7F3D0",
	},
	dark: {
		background: "#0A0C0E",
		surface: "#131619",
		raised: "#1D2125",
		border: "#262B30",
		foreground: "#F2F4F5",
		muted: "#8B949C",
		subtle: "#5E666E",
		accent: "#34D399",
		accentSoft: "#062C22",
		accentInk: "#6EE7B7",
		bubbleOwn: "#10B981",
		bubbleOwnForeground: "#021F16",
		danger: "#F87171",
		warning: "#FBBF24",
		seen: "#064E3B",
	},
} as const;

export type Palette = (typeof palette)["light" | "dark"];

export function useTheme() {
	const { colorScheme } = useColorScheme();
	const dark = colorScheme === "dark";
	return { dark, colors: dark ? palette.dark : palette.light };
}

/** Spring presets: `snappy` for taps and toggles, `soft` for surfaces that travel. */
export const springs = {
	snappy: { damping: 18, stiffness: 260, mass: 0.7 },
	soft: { damping: 22, stiffness: 180, mass: 0.9 },
} as const;
