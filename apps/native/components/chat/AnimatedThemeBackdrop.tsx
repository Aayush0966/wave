import type { AnimatedChatTheme } from "@wave/db/schemas/chat-themes";
import { Image } from "expo-image";
import { memo, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import Svg, {
	Defs,
	LinearGradient,
	Polygon,
	RadialGradient,
	Rect,
	Stop,
} from "react-native-svg";
import { chatThemeArt } from "@/lib/chat-theme-art";

type Size = { width: number; height: number };
type Phase = SharedValue<number>;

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

/** Deterministic scatter so every phone draws the same scene. */
const scatter = (index: number, salt = 0) => ({
	x: ((index * 37 + 11 + salt * 13) % 97) / 97,
	y: ((index * 53 + 29 + salt * 7) % 89) / 89,
});

function Particle({
	theme,
	phase,
	index,
}: {
	theme: AnimatedChatTheme;
	phase: Phase;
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
	phase: Phase;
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

/** Projector dust drifting through the light, plus the flicker of an old reel. */
function Dust({ phase, light }: { phase: Phase; light: string }) {
	const flicker = useAnimatedStyle(() => {
		const t = phase.value * 2 * Math.PI;
		return {
			opacity:
				0.05 +
				0.04 * Math.abs(Math.sin(t * 23)) * Math.abs(Math.sin(t * 7 + 1)),
		};
	});
	return (
		<>
			<Animated.View
				style={[StyleSheet.absoluteFill, { backgroundColor: light }, flicker]}
			/>
			{Array.from({ length: 16 }, (_, index) => (
				<Mote key={index} phase={phase} index={index} light={light} />
			))}
			{[0, 1].map((index) => (
				<Scratch key={index} phase={phase} index={index} />
			))}
		</>
	);
}

function Mote({
	phase,
	index,
	light,
}: {
	phase: Phase;
	index: number;
	light: string;
}) {
	const { x, y } = scatter(index);
	const size = 2 + (index % 3);
	const style = useAnimatedStyle(() => {
		const progress = (phase.value + index * 0.271) % 1;
		const t = progress * 2 * Math.PI;
		return {
			opacity: Math.sin(Math.PI * progress) * (0.35 + (index % 4) * 0.12),
			transform: [
				{ translateX: Math.sin(t + index) * 22 + progress * 30 },
				{ translateY: -progress * 70 + Math.cos(t * 2 + index) * 8 },
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: `${x * 100}%`,
					top: `${20 + y * 70}%`,
					width: size,
					height: size,
					borderRadius: size,
					backgroundColor: light,
				},
				style,
			]}
		/>
	);
}

function Scratch({ phase, index }: { phase: Phase; index: number }) {
	const style = useAnimatedStyle(() => {
		// Each scratch flashes for a few frames, a few times per loop.
		const local = (phase.value * (5 + index * 2) + index * 0.43) % 1;
		return { opacity: local < 0.06 ? 0.35 : 0 };
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					top: 0,
					bottom: 0,
					left: `${27 + index * 41}%`,
					width: 1,
					backgroundColor: "#FFF4DE",
				},
				style,
			]}
		/>
	);
}

/** Searchlights sweeping a comic-book sky above twinkling stars. */
function Searchlights({
	phase,
	size,
	light,
}: {
	phase: Phase;
	size: Size;
	light: string;
}) {
	return (
		<>
			{Array.from({ length: 18 }, (_, index) => (
				<Twinkle
					key={index}
					phase={phase}
					index={index}
					light={light}
					top={0.55}
				/>
			))}
			{[0, 1].map((index) => (
				<Beam
					key={index}
					phase={phase}
					index={index}
					size={size}
					light={light}
				/>
			))}
		</>
	);
}

function Beam({
	phase,
	index,
	size,
	light,
}: {
	phase: Phase;
	index: number;
	size: Size;
	light: string;
}) {
	const height = size.height * 1.05;
	const width = 120;
	const style = useAnimatedStyle(() => {
		const swing = Math.sin(phase.value * 2 * Math.PI + index * 2.1);
		return {
			transform: [
				{ translateY: height / 2 },
				{ rotate: `${(index ? 14 : -18) + swing * 22}deg` },
				{ translateY: -height / 2 },
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					bottom: 0,
					left: `${index ? 62 : 18}%`,
					marginLeft: -width / 2,
					width,
					height,
				},
				style,
			]}
		>
			<Svg width={width} height={height}>
				<Defs>
					<LinearGradient id={`beam${index}`} x1="0" y1="1" x2="0" y2="0">
						<Stop offset="0" stopColor={light} stopOpacity={0.4} />
						<Stop offset="1" stopColor={light} stopOpacity={0} />
					</LinearGradient>
				</Defs>
				<Polygon
					points={`${width / 2 - 4},${height} ${width / 2 + 4},${height} ${width},0 0,0`}
					fill={`url(#beam${index})`}
				/>
			</Svg>
		</Animated.View>
	);
}

function Twinkle({
	phase,
	index,
	light,
	top,
}: {
	phase: Phase;
	index: number;
	light: string;
	top: number;
}) {
	const { x, y } = scatter(index, 3);
	const size = 1.5 + (index % 3) * 0.75;
	const style = useAnimatedStyle(() => ({
		opacity:
			0.2 +
			0.7 *
				Math.abs(
					Math.sin(phase.value * 2 * Math.PI * (2 + (index % 3)) + index),
				),
	}));
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: `${x * 100}%`,
					top: `${y * top * 100}%`,
					width: size,
					height: size,
					borderRadius: size,
					backgroundColor: light,
				},
				style,
			]}
		/>
	);
}

/** Stars stretch into streaks as the ship jumps to lightspeed. */
function Warp({
	phase,
	size,
	light,
}: {
	phase: Phase;
	size: Size;
	light: string;
}) {
	const reach = Math.hypot(size.width, size.height) / 2;
	return (
		<>
			{Array.from({ length: 36 }, (_, index) => (
				<Streak
					key={index}
					phase={phase}
					index={index}
					size={size}
					reach={reach}
					light={light}
				/>
			))}
		</>
	);
}

const streakWidth = 100;

function Streak({
	phase,
	index,
	size,
	reach,
	light,
}: {
	phase: Phase;
	index: number;
	size: Size;
	reach: number;
	light: string;
}) {
	const angle = (index * 137.508) % 360;
	const style = useAnimatedStyle(() => {
		const progress =
			(phase.value * (1 + (index % 3) * 0.35) + index * 0.29) % 1;
		const eased = progress ** 2.6;
		const length = 3 + eased * 170;
		return {
			opacity: Math.min(1, progress * 4) * (1 - eased * 0.4),
			transform: [
				{ rotate: `${angle}deg` },
				{ translateX: 12 + eased * reach + length / 2 },
				{ scaleX: length / streakWidth },
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: size.width / 2 - streakWidth / 2,
					top: size.height / 2 - 1,
					width: streakWidth,
					height: index % 4 ? 1.5 : 2.5,
					borderRadius: 2,
					backgroundColor: index % 5 ? light : "#FFFFFF",
				},
				style,
			]}
		/>
	);
}

const glyphs = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789";

/** Columns of glowing code raining down the screen. */
function CodeRain({
	phase,
	size,
	light,
}: {
	phase: Phase;
	size: Size;
	light: string;
}) {
	const columns = Math.max(8, Math.round(size.width / 26));
	return (
		<>
			{Array.from({ length: columns }, (_, index) => (
				<CodeColumn
					key={index}
					phase={phase}
					index={index}
					left={(index / columns) * size.width + 4}
					screenHeight={size.height}
					light={light}
				/>
			))}
		</>
	);
}

const lineHeight = 17;
const mono = Platform.select({ ios: "Menlo", default: "monospace" });

function CodeColumn({
	phase,
	index,
	left,
	screenHeight,
	light,
}: {
	phase: Phase;
	index: number;
	left: number;
	screenHeight: number;
	light: string;
}) {
	const count = 10 + ((index * 7) % 14);
	const height = count * lineHeight;
	const [text] = useState(() =>
		Array.from(
			{ length: count },
			(_, line) => glyphs[(index * 31 + line * 17) % glyphs.length],
		).join("\n"),
	);
	const style = useAnimatedStyle(() => {
		const progress =
			(phase.value * (1 + (index % 3) * 0.4) + index * 0.317) % 1;
		return {
			transform: [{ translateY: -height + progress * (screenHeight + height) }],
		};
	});
	return (
		<Animated.View style={[{ position: "absolute", top: 0, left }, style]}>
			<Text
				style={{
					color: light,
					opacity: 0.22 + (index % 4) * 0.1,
					fontSize: 14,
					lineHeight,
					fontFamily: mono,
					textShadowColor: light,
					textShadowRadius: 6,
				}}
			>
				{text}
			</Text>
			<Text
				style={{
					color: "#E8FFEE",
					fontSize: 14,
					lineHeight,
					fontFamily: mono,
					textShadowColor: light,
					textShadowRadius: 8,
				}}
			>
				{glyphs[(index * 11) % glyphs.length]}
			</Text>
		</Animated.View>
	);
}

/** Buzzing neon, a CRT scanline and pixels floating up from the cabinets. */
function Neon({
	phase,
	size,
	light,
}: {
	phase: Phase;
	size: Size;
	light: string;
}) {
	const glow = useAnimatedStyle(() => {
		const t = phase.value * 2 * Math.PI;
		const buzz = (phase.value * 9) % 1 < 0.03 ? 0.5 : 1;
		return { opacity: (0.06 + 0.06 * (0.5 + 0.5 * Math.sin(t * 2))) * buzz };
	});
	const scan = useAnimatedStyle(() => ({
		transform: [{ translateY: phase.value * size.height }],
	}));
	return (
		<>
			<Animated.View
				style={[StyleSheet.absoluteFill, { backgroundColor: light }, glow]}
			/>
			<Animated.View
				style={[
					{
						position: "absolute",
						top: 0,
						left: 0,
						right: 0,
						height: 2,
						backgroundColor: "#6FF6FF",
						opacity: 0.18,
					},
					scan,
				]}
			/>
			{Array.from({ length: 12 }, (_, index) => (
				<Pixel
					key={index}
					phase={phase}
					index={index}
					screenHeight={size.height}
					color={index % 2 ? "#6FF6FF" : light}
				/>
			))}
		</>
	);
}

function Pixel({
	phase,
	index,
	screenHeight,
	color,
}: {
	phase: Phase;
	index: number;
	screenHeight: number;
	color: string;
}) {
	const { x } = scatter(index, 5);
	const size = 3 + (index % 3) * 2;
	const style = useAnimatedStyle(() => {
		const progress = (phase.value * (1 + (index % 2) * 0.5) + index * 0.41) % 1;
		return {
			opacity: Math.sin(Math.PI * progress) * 0.7,
			transform: [
				{ translateY: screenHeight * (1 - progress * 0.75) },
				{ rotate: `${progress * 180}deg` },
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					top: 0,
					left: `${x * 100}%`,
					width: size,
					height: size,
					backgroundColor: color,
				},
				style,
			]}
		/>
	);
}

/** Fireflies wander and blink across the forest floor. */
function Firefly({
	phase,
	index,
	light,
}: {
	phase: Phase;
	index: number;
	light: string;
}) {
	const { x, y } = scatter(index, 2);
	const style = useAnimatedStyle(() => {
		const t = phase.value * 2 * Math.PI;
		const blink = Math.max(0, Math.sin(t * (3 + (index % 4)) + index * 1.7));
		return {
			opacity: blink ** 2,
			transform: [
				{ translateX: Math.sin(t * (1 + (index % 3)) + index) * 26 },
				{ translateY: Math.cos(t * (2 + (index % 2)) + index * 0.7) * 18 },
			],
		};
	});
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: `${x * 100}%`,
					top: `${35 + y * 60}%`,
					width: 16,
					height: 16,
					borderRadius: 8,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: `${light}33`,
				},
				style,
			]}
		>
			<View
				style={{
					width: 5,
					height: 5,
					borderRadius: 3,
					backgroundColor: light,
					shadowColor: light,
					shadowOpacity: 1,
					shadowRadius: 6,
				}}
			/>
		</Animated.View>
	);
}

function Glow({
	theme,
	colors,
}: {
	theme: AnimatedChatTheme;
	colors: readonly [string, string];
}) {
	return (
		<Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
			<Defs>
				<RadialGradient id={`glow-${theme}`} cx="50%" cy="50%" r="75%">
					<Stop offset="0" stopColor={colors[0]} />
					<Stop offset="1" stopColor={colors[1]} />
				</RadialGradient>
			</Defs>
			<Rect width="100%" height="100%" fill={`url(#glow-${theme})`} />
		</Svg>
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
	const [size, setSize] = useState<Size | null>(null);
	const kind = art.particle;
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
	const light = art.light;
	const sized =
		kind === "rain" ||
		kind === "lantern" ||
		kind === "searchlight" ||
		kind === "warp" ||
		kind === "code" ||
		kind === "neon";

	return (
		<>
			{art.source !== null ? (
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
			) : (
				art.glow && <Glow theme={theme} colors={art.glow} />
			)}
			{!still && kind && (
				<View
					pointerEvents="none"
					style={StyleSheet.absoluteFill}
					onLayout={
						sized
							? ({ nativeEvent: { layout } }) =>
									setSize((current) =>
										current?.width === layout.width &&
										current.height === layout.height
											? current
											: { width: layout.width, height: layout.height },
									)
							: undefined
					}
				>
					{kind === "petal" || kind === "comet" ? (
						particlePositions.map(({ x }, index) => (
							<Particle key={x} theme={theme} phase={phase} index={index} />
						))
					) : kind === "dust" ? (
						<Dust phase={phase} light={light} />
					) : kind === "firefly" ? (
						Array.from({ length: 14 }, (_, index) => (
							<Firefly key={index} phase={phase} index={index} light={light} />
						))
					) : !size ? null : kind === "rain" || kind === "lantern" ? (
						Array.from({ length: kind === "rain" ? 18 : 8 }, (_, index) => (
							<WeatherParticle
								key={`${kind}-${index}`}
								phase={phase}
								index={index}
								kind={kind}
								screenHeight={size.height}
								drift={art.drift}
								light={light}
							/>
						))
					) : kind === "searchlight" ? (
						<Searchlights phase={phase} size={size} light={light} />
					) : kind === "warp" ? (
						<Warp phase={phase} size={size} light={light} />
					) : kind === "code" ? (
						<CodeRain phase={phase} size={size} light={light} />
					) : (
						<Neon phase={phase} size={size} light={light} />
					)}
				</View>
			)}
		</>
	);
});
