export const animatedChatThemeNames = {
	afterglow: "Love Story",
	orbit: "Deep Orbit",
	"rain-on-glass": "Rain on Glass",
	"paper-lanterns": "Paper Lanterns",
	"tidal-glass": "Tidal Glass",
} as const;

export type AnimatedChatTheme = keyof typeof animatedChatThemeNames;

export const sharedChatThemes = [
	"wave",
	...(Object.keys(animatedChatThemeNames) as AnimatedChatTheme[]),
] as const;

export function isAnimatedChatTheme(value: string): value is AnimatedChatTheme {
	return Object.hasOwn(animatedChatThemeNames, value);
}

export function themeDisplayName(theme: string) {
	return isAnimatedChatTheme(theme)
		? animatedChatThemeNames[theme]
		: theme.charAt(0).toUpperCase() + theme.slice(1);
}
