import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";
import { Image } from "expo-image";
import { memo, useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { chatThemeArt } from "@/lib/chat-theme-art";

const particlePositions = [
	{ x: 0.13, y: 0.2 },
	{ x: 0.76, y: 0.17 },
	{ x: 0.3, y: 0.44 },
	{ x: 0.76, y: 0.49 },
	{ x: 0.22, y: 0.68 },
	{ x: 0.57, y: 0.69 },
	{ x: 0.69, y: 0.86 },
	{ x: 0.35, y: 0.84 },
] as const;

function Particle({
	theme,
	phase,
	index,
}: {
	theme: AnimatedChatTheme;
	phase: SharedValue<number>;
	index: number;
}) {
	const { particle, light, drift, rise } = chatThemeArt[theme];
	const position = particlePositions[index];
	const style = useAnimatedStyle(() => {
		const progress = (phase.value + index * 0.373) % 1;
		const pulse = Math.sin(Math.PI * progress);
		return {
			opacity: pulse ** (particle === "comet" ? 10 : 1.5) * 0.64,
			transform: [
				{
					translateX: progress * drift + Math.sin(2 * Math.PI * progress) * 12,
				},
				{ translateY: -progress * rise },
				{ rotate: particle === "comet" ? "-32deg" : `${pulse * 40}deg` },
				{ scale: 0.7 + pulse * 0.7 },
			],
		};
	});
	if (!position) return null;
	const width =
		particle === "comet" ? 34 : particle === "petal" ? 8 : 3 + (index % 3);
	const height = particle === "comet" ? 2 : particle === "petal" ? 5 : width;
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: `${position.x * 100}%`,
					top: `${position.y * 100}%`,
					width,
					height,
					backgroundColor: light,
					borderRadius: particle === "pixel" ? 1 : height,
					borderBottomLeftRadius: particle === "petal" ? 0 : undefined,
				},
				style,
			]}
		/>
	);
}

export default memo(function AnimatedThemeBackdrop({
	theme,
	still,
}: {
	theme: AnimatedChatTheme;
	still: boolean;
}) {
	const art = chatThemeArt[theme];
	const phase = useSharedValue(0);
	useEffect(() => {
		if (still) return;
		phase.value = withRepeat(
			withTiming(1, { duration: art.duration, easing: Easing.linear }),
			-1,
		);
		return () => cancelAnimation(phase);
	}, [art.duration, phase, still]);
	const camera = useAnimatedStyle(() => ({
		transform: [
			{ scale: 1 + 0.025 * (1 - Math.cos(2 * Math.PI * phase.value)) },
		],
	}));

	return (
		<>
			<Animated.View
				style={[StyleSheet.absoluteFill, still ? undefined : camera]}
			>
				<Image
					source={art.source}
					contentFit="cover"
					contentPosition="bottom"
					cachePolicy="memory-disk"
					style={StyleSheet.absoluteFill}
				/>
			</Animated.View>
			{!still &&
				particlePositions.map(({ x }, index) => (
					<Particle key={x} theme={theme} phase={phase} index={index} />
				))}
		</>
	);
});
