/** Wave defaults, also used by the CSS fallback before a theme scope mounts. */
export const palette = {
	light: {
		background: "#F9F6EF",
		surface: "#FFFDFA",
		raised: "#F0ECE3",
		border: "#E6E1D8",
		foreground: "#0B3025",
		muted: "#48564E",
		subtle: "#626D65",
		accent: "#104D37",
		accentSoft: "#DDEBDE",
		accentInk: "#124E38",
		bubbleOwn: "#0E5138",
		bubbleOwnForeground: "#FFFDF6",
		danger: "#B42318",
		warning: "#855C17",
		seen: "#C6E7CB",
	},
	dark: {
		background: "#071221",
		surface: "#1C2634",
		raised: "#222F40",
		border: "#283445",
		foreground: "#FAF6EE",
		muted: "#CED4E0",
		subtle: "#A7B4C8",
		accent: "#B6CBFF",
		accentSoft: "#203354",
		accentInk: "#B6CBFF",
		bubbleOwn: "#B2C8F8",
		bubbleOwnForeground: "#071428",
		danger: "#FF9391",
		warning: "#F1CA86",
		seen: "#24477A",
	},
} as const;

export type Palette = { [Token in keyof typeof palette.light]: string };
export type ThemeMode = "light" | "dark";

export const appThemeNames = {
	wave: "Wave",
	lagoon: "Lagoon",
	alpenglow: "Alpenglow",
	glacier: "Glacier",
	graphite: "Graphite",
} as const;
export type AppTheme = keyof typeof appThemeNames;

export function isLandscape(theme: AppTheme) {
	return theme === "wave" || theme === "lagoon" || theme === "alpenglow";
}

const appPalettes: Record<AppTheme, Record<ThemeMode, Partial<Palette>>> = {
	wave: { light: {}, dark: {} },
	glacier: {
		light: {
			background: "#F1F7FC",
			surface: "#FCFEFF",
			raised: "#E4F0FA",
			border: "#CDDDEA",
			foreground: "#14283D",
			muted: "#4C647C",
			subtle: "#607890",
			accent: "#0967B4",
			accentSoft: "#D9EDFF",
			accentInk: "#084D82",
			bubbleOwn: "#0C609F",
			seen: "#B5DBFB",
		},
		dark: {
			background: "#091420",
			surface: "#102132",
			raised: "#1A2D41",
			border: "#294158",
			foreground: "#ECF6FF",
			muted: "#A6BED4",
			subtle: "#88A0B7",
			accent: "#7BC3FF",
			accentSoft: "#163854",
			accentInk: "#A4D5FF",
			bubbleOwn: "#7BC3FF",
			bubbleOwnForeground: "#0B263E",
			seen: "#19476A",
		},
	},
	lagoon: {
		light: {
			background: "#EFFAF6",
			surface: "#FAFFFC",
			raised: "#DBF1EE",
			border: "#C2DFDC",
			foreground: "#092F33",
			muted: "#365C5B",
			subtle: "#486867",
			accent: "#006864",
			accentInk: "#005C58",
			accentSoft: "#CDEFEA",
			bubbleOwn: "#006561",
		},
		dark: {
			background: "#031E25",
			surface: "#103239",
			raised: "#16434B",
			border: "#27535D",
			foreground: "#E4FFFB",
			muted: "#B4D4D3",
			subtle: "#97BCBF",
			accent: "#73E4D1",
			accentSoft: "#154749",
			accentInk: "#93EFDD",
			bubbleOwn: "#84E6D2",
			bubbleOwnForeground: "#092D30",
			seen: "#125755",
		},
	},
	alpenglow: {
		light: {
			background: "#FBF4E9",
			surface: "#FFFCF5",
			raised: "#F2E7D5",
			border: "#E9D6BD",
			foreground: "#332316",
			muted: "#715841",
			subtle: "#84664C",
			accent: "#9C4B25",
			accentSoft: "#F7DFC6",
			accentInk: "#813611",
			bubbleOwn: "#954320",
			seen: "#F2CFAB",
		},
		dark: {
			background: "#171022",
			surface: "#21182E",
			raised: "#30223F",
			border: "#463259",
			foreground: "#FAF0FF",
			muted: "#C1ADCD",
			subtle: "#A48CB3",
			accent: "#DAB2FF",
			accentSoft: "#41255B",
			accentInk: "#E6C9FF",
			bubbleOwn: "#DAB2FF",
			bubbleOwnForeground: "#32184A",
			seen: "#563678",
		},
	},
	graphite: {
		light: {
			background: "#F4F5F7",
			surface: "#FFFFFF",
			raised: "#E8EAEE",
			border: "#D5D8DF",
			foreground: "#191C24",
			muted: "#515867",
			subtle: "#646D7D",
			accent: "#44506A",
			accentSoft: "#E1E6EF",
			accentInk: "#34415A",
			bubbleOwn: "#34415A",
			seen: "#C4CDDD",
		},
		dark: {
			background: "#101114",
			surface: "#1A1C21",
			raised: "#252830",
			border: "#393E49",
			foreground: "#F4F5F9",
			muted: "#B2B9C7",
			subtle: "#929BAD",
			accent: "#B6C4E1",
			accentSoft: "#2D3648",
			accentInk: "#D5E0F6",
			bubbleOwn: "#B6C4E1",
			bubbleOwnForeground: "#202B40",
			seen: "#3F4D66",
		},
	},
};

export function appColors(theme: AppTheme, mode: ThemeMode): Palette {
	return { ...palette[mode], ...appPalettes[theme][mode] };
}

export function parseAppTheme(value: string | null): AppTheme {
	return value && Object.hasOwn(appThemeNames, value)
		? (value as AppTheme)
		: "wave";
}
