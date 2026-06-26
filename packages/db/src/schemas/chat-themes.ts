export const animatedChatThemeNames = {
	cinema: "Cinema",
	skyline: "Skyline Hero",
	afterglow: "Love Story",
	orbit: "Deep Orbit",
	enchanted: "Enchanted Woods",
	arcade: "Neon Arcade",
} as const;

export type AnimatedChatTheme = keyof typeof animatedChatThemeNames;

export const sharedChatThemes = [
	"wave",
	"ocean",
	"lavender",
	"rose",
	"ember",
	"midnight",
	"matcha",
	"neon",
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
