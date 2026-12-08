/** Wave defaults, also used by the CSS fallback before a theme scope mounts. */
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
