export const animatedChatThemeNames = {
	afterglow: "Love Story",
	orbit: "Deep Orbit",
	"rain-on-glass": "Rain on Glass",
	"paper-lanterns": "Paper Lanterns",
	"tidal-glass": "Tidal Glass",
	cinema: "Movie Night",
	skyline: "Hero City",
	hyperspace: "Hyperspace",
	"digital-rain": "Digital Rain",
	arcade: "Neon Arcade",
	enchanted: "Enchanted Forest",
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
