import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/lib/theme";

const art = {
	header: {
		light: require("../../assets/horizon/koshi-header.webp"),
		dark: require("../../assets/horizon/moonrise-header.webp"),
	},
	chat: {
		light: require("../../assets/horizon/koshi-chat.webp"),
		dark: require("../../assets/horizon/moonrise-chat.webp"),
	},
};

/** Keep the scene outside the scrolling message cells. Blend only the edge
 * adjoining the page so the horizon stays sharp on different screen sizes. */
export const HorizonLandscape = memo(function HorizonLandscape({
	position,
}: {
	position: keyof typeof art;
}) {
	const { dark, colors } = useTheme();
	const chat = position === "chat";
	const fade = chat ? "chat-sky" : "header-edge";
	return (
		<View
			accessible={false}
			pointerEvents="none"
			style={StyleSheet.absoluteFill}
		>
			{chat && dark && (
				<Svg
					width="100%"
					height="100%"
					viewBox="0 0 390 680"
					preserveAspectRatio="xMidYMin slice"
					style={StyleSheet.absoluteFill}
				>
					<Path
						d="M19 34h.1 M41 10h.1 M78 20h.1 M124 40h.1 M147 12h.1 M247 22h.1 M293 44h.1 M334 17h.1 M377 31h.1 M316 81h.1 M260 66h.1 M358 124h.1 M22 146h.1 M179 179h.1 M365 212h.1 M9 303h.1 M332 275h.1 M369 389h.1 M127 352h.1 M42 447h.1 M235 422h.1 M82 498h.1 M348 527h.1"
						stroke="#F8EADA"
						strokeOpacity={0.68}
						strokeWidth={0.85}
						strokeLinecap="round"
					/>
				</Svg>
			)}
			<View style={chat ? styles.footer : StyleSheet.absoluteFill}>
				<Image
					source={art[position][dark ? "dark" : "light"]}
					style={StyleSheet.absoluteFill}
					contentFit="fill"
					cachePolicy="memory"
					transition={0}
				/>
				<Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
					<Defs>
						<LinearGradient
							id={fade}
							x1="0"
							x2="0"
							y1={chat ? "0" : "1"}
							y2={chat ? "1" : "0"}
						>
							<Stop offset="0" stopColor={colors.background} />
							<Stop
								offset={chat ? "0.45" : "0.14"}
								stopColor={colors.background}
								stopOpacity={0}
							/>
						</LinearGradient>
					</Defs>
					<Rect width="100%" height="100%" fill={`url(#${fade})`} />
				</Svg>
			</View>
		</View>
	);
});

const styles = StyleSheet.create({
	footer: {
		position: "absolute",
		bottom: 0,
		width: "100%",
		aspectRatio: 2.4,
		maxHeight: 230,
	},
});
