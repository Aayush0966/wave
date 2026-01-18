import type { ChatWallpaper } from "@wave/state";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { wallpaperColors } from "@/lib/chat-appearance";
import { useTheme } from "@/lib/theme";

export default function ConversationWallpaper({
	wallpaper,
	animate = false,
}: {
	wallpaper: ChatWallpaper;
	animate?: boolean;
}) {
	const { dark, colors } = useTheme();
	const artwork =
		wallpaper === "plain"
			? null
			: wallpaperColors[wallpaper][dark ? "dark" : "light"];
	return (
		<Animated.View
			key={wallpaper}
			accessible={false}
			pointerEvents="none"
			entering={animate ? FadeIn.duration(200) : undefined}
			style={[
				StyleSheet.absoluteFill,
				{
					overflow: "hidden",
					backgroundColor: artwork?.base ?? colors.background,
				},
			]}
		>
			{artwork && (
				<>
					<View
						style={{
							position: "absolute",
							top: "-20%",
							right: "-22%",
							width: "104%",
							aspectRatio: 1,
							borderRadius: 9999,
							backgroundColor: artwork.shape,
						}}
					/>
					<View
						style={{
							position: "absolute",
							bottom: "-25%",
							left: "-24%",
							width: "112%",
							aspectRatio: 1,
							borderRadius: 9999,
							borderWidth: 1,
							borderColor: artwork.line,
						}}
					/>
				</>
			)}
		</Animated.View>
	);
}
