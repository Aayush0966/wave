import { createContext, useContext, useMemo } from "react";
import { useColorScheme } from "react-native";
import { Easing } from "react-native-reanimated";
import { usePreferencesStore } from "./appearance";
import { appColors, isLandscape, type Palette, palette } from "./theme-colors";

export type Theme = { dark: boolean; colors: Palette; landscape: boolean };
export const ThemeContext = createContext<Theme>({
	dark: false,
	colors: palette.light,
	landscape: true,
});

export function useTheme() {
	return useContext(ThemeContext);
}

export function useAppTheme(): Theme {
	const system = useColorScheme();
	const appearance = usePreferencesStore((state) => state.appearance);
	const appTheme = usePreferencesStore((state) => state.appTheme);
	const dark = (appearance === "system" ? system : appearance) === "dark";
	return useMemo(
		() => ({
			dark,
			landscape: isLandscape(appTheme),
			colors: appColors(appTheme, dark ? "dark" : "light"),
		}),
		[appTheme, dark],
	);
}

export const motion = {
	quick: { duration: 150, easing: Easing.out(Easing.cubic) },
	standard: { duration: 230, easing: Easing.out(Easing.cubic) },
} as const;
