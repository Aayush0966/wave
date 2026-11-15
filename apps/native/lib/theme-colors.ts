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
	glacier: "Glacier",
	orchid: "Orchid",
	dune: "Dune",
	graphite: "Graphite",
} as const;
export type AppTheme = keyof typeof appThemeNames;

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
	orchid: {
		light: {
			background: "#F8F3FC",
			surface: "#FFFCFF",
			raised: "#F0E7F8",
			border: "#E1D3EE",
			foreground: "#2C1B38",
			muted: "#6B5479",
			subtle: "#796287",
			accent: "#7838B1",
			accentSoft: "#ECDCF9",
			accentInk: "#692A9D",
			bubbleOwn: "#7234A2",
			seen: "#DCBDEE",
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
	dune: {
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
			background: "#1C130D",
			surface: "#271C14",
			raised: "#37271C",
			border: "#513A29",
			foreground: "#FFF4E4",
			muted: "#C9B29B",
			subtle: "#AC9278",
			accent: "#FFBA8C",
			accentSoft: "#4B2C1D",
			accentInk: "#FFD1AE",
			bubbleOwn: "#FFBA8C",
			bubbleOwnForeground: "#3B2011",
			seen: "#65412C",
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
