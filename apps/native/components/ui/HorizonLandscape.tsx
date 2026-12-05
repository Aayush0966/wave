import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { usePreferencesStore } from "@/lib/appearance";
import { useTheme } from "@/lib/theme";
import { type AppTheme, isLandscape } from "@/lib/theme-colors";

const scenes = {
	wave: {
		light: require("../../assets/horizon/wave-light.webp"),
		dark: require("../../assets/horizon/wave-dark.webp"),
	},
	lagoon: {
		light: require("../../assets/horizon/lagoon-light.webp"),
		dark: require("../../assets/horizon/lagoon-dark.webp"),
	},
	alpenglow: {
		light: require("../../assets/horizon/alpenglow-light.webp"),
		dark: require("../../assets/horizon/alpenglow-dark.webp"),
	},
};
export function landscapeSource(theme: AppTheme, dark: boolean) {
	return isLandscape(theme)
		? scenes[theme][dark ? "dark" : "light"]
		: undefined;
}

// One fixed image behind the list. Keep the text area quiet without blurring on scroll.
export const HorizonLandscape = memo(function HorizonLandscape({
	position,
}: {
	position: "header" | "chat" | "inbox";
}) {
	const { dark, colors } = useTheme();
	const theme = usePreferencesStore((s) => s.appTheme);
	const header = position === "header";
	const inbox = position === "inbox";
	const source =
		header && theme === "wave"
			? dark
				? require("../../assets/horizon/moonrise-header.webp")
				: require("../../assets/horizon/koshi-header.webp")
			: landscapeSource(theme, dark);
	const id = `wash-${position}`;
	return (
		<View
			accessible={false}
			pointerEvents="none"
			style={StyleSheet.absoluteFill}
		>
			<Image
				source={source}
				style={StyleSheet.absoluteFill}
				contentFit="cover"
				contentPosition={header ? "center" : "top"}
				cachePolicy="memory"
				transition={0}
			/>
			<Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
				<Defs>
					<LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
						<Stop
							offset="0"
							stopColor={colors.background}
							stopOpacity={header ? 0.18 : 0.4}
						/>
						<Stop
							offset="0.18"
							stopColor={colors.background}
							stopOpacity={header ? 0.22 : inbox ? 0.48 : 0.36}
						/>
						<Stop
							offset="0.55"
							stopColor={colors.background}
							stopOpacity={header ? 0.26 : inbox ? 0.84 : 0.67}
						/>
						<Stop
							offset="1"
							stopColor={colors.background}
							stopOpacity={header ? 1 : inbox ? 0.77 : 0.57}
						/>
					</LinearGradient>
				</Defs>
				<Rect width="100%" height="100%" fill={`url(#${id})`} />
			</Svg>
		</View>
	);
});
