import { vars } from "nativewind";
import { type ReactNode, useMemo } from "react";
import { View } from "react-native";
import { ThemeContext } from "@/lib/theme";
import type { Palette } from "@/lib/theme-colors";

export function ThemeScope({
	dark,
	colors,
	children,
}: {
	dark: boolean;
	colors: Palette;
	children: ReactNode;
}) {
	const css = useMemo(
		() =>
			vars(
				Object.fromEntries(
					Object.entries(colors).map(([token, hex]) => [
						`--${token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
						[1, 3, 5]
							.map((offset) =>
								Number.parseInt(hex.slice(offset, offset + 2), 16),
							)
							.join(" "),
					]),
				),
			),
		[colors],
	);
	const value = useMemo(() => ({ dark, colors }), [dark, colors]);
	return (
		<ThemeContext.Provider value={value}>
			<View style={[css, { flex: 1, backgroundColor: colors.background }]}>
				{children}
			</View>
		</ThemeContext.Provider>
	);
}
