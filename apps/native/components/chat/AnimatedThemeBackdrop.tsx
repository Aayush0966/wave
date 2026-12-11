import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";
import { Image } from "expo-image";
import { memo, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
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
	const width = particle === "comet" ? 34 : 8;
	const height = particle === "comet" ? 2 : 5;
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
					borderRadius: height,
					borderBottomLeftRadius: particle === "petal" ? 0 : undefined,
				},
				style,
			]}
		/>
	);
}

function WeatherParticle({
	phase,
	index,
	screenHeight,
	kind,
	drift,
	light,
}: {
	phase: SharedValue<number>;
	index: number;
	screenHeight: number;
	kind: "rain" | "lantern";
	drift: number;
	light: string;
}) {
	const rain = kind === "rain";
	const width = rain ? 1.2 : 23 + ((index * 13) % 17);
	const height = rain ? 17 + ((index * 19) % 28) : width * (128 / 112);
	const left = ((index * 37 + 11) % 105) - 3;
	const style = useAnimatedStyle(() => {
		const progress =
			(phase.value * (rain ? 2 + (index % 2) : 1) + index * 0.381) % 1;
		const pulse = Math.sin(Math.PI * progress);
		const distance = (screenHeight + height) * progress;
		return {
			opacity: pulse * (rain ? 0.24 + (index % 3) * 0.075 : 0.74),
			transform: [
				{
					translateX:
						progress * drift +
						(rain ? 0 : Math.sin(progress * Math.PI * 2) * 12),
				},
				{ translateY: rain ? distance - height : screenHeight - distance },
				{
					rotate: rain ? "8deg" : `${Math.sin(progress * Math.PI * 2) * 5}deg`,
				},
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					top: 0,
					left: `${left}%`,
					width,
					height,
					borderRadius: rain ? width : undefined,
					backgroundColor: rain ? light : undefined,
				},
				style,
			]}
		>
			{!rain && (
				<Image
					source={require("../../assets/chat-themes/lantern-sprite.webp")}
					style={StyleSheet.absoluteFill}
				/>
			)}
		</Animated.View>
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
	const [height, setHeight] = useState(0);
	const weather =
		art.particle === "rain" || art.particle === "lantern" ? art.particle : null;
	const tidal = theme === "tidal-glass";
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
			{ translateX: tidal ? Math.sin(2 * Math.PI * phase.value) * 9 : 0 },
			{
				scale:
					(tidal ? 1.08 : 1) +
					0.025 * (1 - Math.cos(2 * Math.PI * phase.value)),
			},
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
			{weather ? (
				<View
					pointerEvents="none"
					style={StyleSheet.absoluteFill}
					onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
				>
					{height > 0 &&
						Array.from({ length: weather === "rain" ? 18 : 8 }, (_, index) => (
							<WeatherParticle
								key={`${weather}-${index}`}
								phase={phase}
								index={index}
								kind={weather}
								screenHeight={height}
								drift={art.drift}
								light={art.light}
							/>
						))}
				</View>
			) : (
				!still &&
				art.particle &&
				particlePositions.map(({ x }, index) => (
					<Particle key={x} theme={theme} phase={phase} index={index} />
				))
			)}
		</>
	);
});
