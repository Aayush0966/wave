import Ionicons from "@expo/vector-icons/Ionicons";
import { isAnimatedChatTheme } from "@wave/db/schemas/chat-themes";
import type { ChatTheme, ChatWallpaper } from "@wave/state";
import { Image } from "expo-image";
import { memo, useEffect, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	FadeIn,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { HorizonLandscape } from "@/components/ui/HorizonLandscape";
import { usePreferencesStore } from "@/lib/appearance";
import { authHeaders } from "@/lib/auth-client";
import { wallpaperColors } from "@/lib/chat-appearance";
import { env } from "@/lib/env";
import { useTheme } from "@/lib/theme";
import { isLandscape } from "@/lib/theme-colors";
import { privateWallpaperUri, wallpaperCache } from "@/lib/wallpaper";
import AnimatedThemeBackdrop from "./AnimatedThemeBackdrop";

type Size = { width: number; height: number };
type Mode = "light" | "dark";

const scenes = {
	drift: {
		light: { base: "#F4F1FA", parts: ["#F7CFE0", "#CFE0FA", "#CDEFE1"] },
		dark: { base: "#0E1120", parts: ["#3A1F45", "#162D55", "#0F3B33"] },
	},
	hearts: {
		light: { base: "#FFF2F5", parts: ["#F6B3C6", "#F9CBD8", "#F28FAD"] },
		dark: { base: "#1B1015", parts: ["#5C2639", "#4A1F30", "#7A2E48"] },
	},
	stars: {
		light: { base: "#EEEAF8", parts: ["#B6A5E0", "#CDBEF0", "#D9B86C"] },
		dark: { base: "#0A0F22", parts: ["#FFFFFF", "#C7D2FE", "#FDE68A"] },
	},
	bubbles: {
		light: { base: "#EAF6FA", parts: ["#B9DFEE", "#CBE8F3", "#A6D5E8"] },
		dark: { base: "#0C1A20", parts: ["#1E4150", "#183641", "#285566"] },
	},
	fireflies: {
		light: { base: "#E9F4DF", parts: ["#678226", "#8B7429", "#44794C"] },
		dark: { base: "#0C1D15", parts: ["#D7F771", "#FFE496", "#A5E492"] },
	},
	haze: {
		light: { base: "#F6EDF8", parts: ["#DCBAF5", "#BEBBFF", "#F6B9D9"] },
		dark: { base: "#1C112C", parts: ["#6B397A", "#343D84", "#6B2F59"] },
	},
} as const;

/** A repeatable sequence of numbers in [0, 1), so particles land in the same places every render. */
const seeded = (index: number, salt: number) => {
	const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
	return value - Math.floor(value);
};

function Blob({
	size,
	color,
	index,
	still,
}: {
	size: Size;
	color: string;
	index: number;
	still: boolean;
}) {
	const diameter = Math.max(size.width, size.height) * (0.75 + index * 0.12);
	const drift = useSharedValue(0);
	useEffect(() => {
		if (still) return;
		drift.value = withRepeat(
			withTiming(1, {
				duration: 14_000 + index * 4_000,
				easing: Easing.inOut(Easing.sin),
			}),
			-1,
			true,
		);
		return () => cancelAnimation(drift);
	}, [drift, index, still]);
	const startX = [-0.35, 0.45, -0.1][index % 3] ?? 0;
	const startY = [-0.25, 0.1, 0.55][index % 3] ?? 0;
	const style = useAnimatedStyle(() => ({
		transform: [
			{
				translateX:
					size.width * startX +
					drift.value * size.width * (index % 2 ? -0.25 : 0.3),
			},
			{
				translateY:
					size.height * startY +
					drift.value * size.height * (index % 2 ? 0.2 : -0.18),
			},
			{ scale: 1 + drift.value * 0.12 },
		],
	}));
	const id = `blob-${index}`;
	return (
		<Animated.View
			style={[
				{ position: "absolute", width: diameter, height: diameter },
				style,
			]}
		>
			<Svg width={diameter} height={diameter}>
				<Defs>
					<RadialGradient id={id} cx="50%" cy="50%" r="50%">
						<Stop offset="0" stopColor={color} stopOpacity="0.95" />
						<Stop offset="0.6" stopColor={color} stopOpacity="0.35" />
						<Stop offset="1" stopColor={color} stopOpacity="0" />
					</RadialGradient>
				</Defs>
				<Rect width={diameter} height={diameter} fill={`url(#${id})`} />
			</Svg>
		</Animated.View>
	);
}

/** Something drifting upward: a heart or a bubble, swaying as it rises. */
function Riser({
	size,
	index,
	color,
	kind,
	still,
}: {
	size: Size;
	index: number;
	color: string;
	kind: "heart" | "bubble";
	still: boolean;
}) {
	const scale = 0.55 + seeded(index, 1) * 0.9;
	const box = (kind === "heart" ? 18 : 26) * scale;
	const x = seeded(index, 2) * (size.width - box);
	const duration = 11_000 + seeded(index, 3) * 9_000;
	const offset = seeded(index, 4);
	const rise = useSharedValue(still ? offset : 0);
	useEffect(() => {
		if (still) return;
		rise.value = withDelay(
			offset * duration,
			withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false),
		);
		return () => cancelAnimation(rise);
	}, [duration, offset, rise, still]);
	const style = useAnimatedStyle(() => {
		const travel = size.height + box * 2;
		return {
			opacity:
				rise.value < 0.08
					? rise.value / 0.08
					: rise.value > 0.85
						? (1 - rise.value) / 0.15
						: 1,
			transform: [
				{ translateX: x + Math.sin(rise.value * Math.PI * 4 + index) * 14 },
				{ translateY: size.height + box - rise.value * travel },
				{ rotate: `${Math.sin(rise.value * Math.PI * 2 + index) * 14}deg` },
			],
		};
	});
	return (
		<Animated.View style={[{ position: "absolute", top: 0, left: 0 }, style]}>
			{kind === "heart" ? (
				<Ionicons name="heart" size={box} color={color} />
			) : (
				<View
					style={{
						width: box,
						height: box,
						borderRadius: box / 2,
						borderWidth: 1.5,
						borderColor: color,
						backgroundColor: `${color}33`,
					}}
				>
					<View
						style={{
							position: "absolute",
							top: box * 0.18,
							left: box * 0.22,
							width: box * 0.22,
							height: box * 0.22,
							borderRadius: box,
							backgroundColor: "rgba(255,255,255,0.55)",
						}}
					/>
				</View>
			)}
		</Animated.View>
	);
}

function Star({
	size,
	index,
	color,
	still,
}: {
	size: Size;
	index: number;
	color: string;
	still: boolean;
}) {
	const dot = 1.5 + seeded(index, 5) * 2.5;
	const glow = useSharedValue(0.35 + seeded(index, 6) * 0.5);
	useEffect(() => {
		if (still) return;
		const period = 1_800 + seeded(index, 7) * 3_200;
		glow.value = withDelay(
			seeded(index, 8) * 3_000,
			withRepeat(
				withSequence(
					withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }),
					withTiming(0.2, {
						duration: period,
						easing: Easing.inOut(Easing.sin),
					}),
				),
				-1,
			),
		);
		return () => cancelAnimation(glow);
	}, [glow, index, still]);
	const style = useAnimatedStyle(() => ({
		opacity: glow.value,
		transform: [{ scale: 0.7 + glow.value * 0.5 }],
	}));
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					left: seeded(index, 9) * size.width,
					top: seeded(index, 10) * size.height,
					width: dot,
					height: dot,
					borderRadius: dot,
					backgroundColor: color,
					shadowColor: color,
					shadowOpacity: 0.9,
					shadowRadius: 4,
				},
				style,
			]}
		/>
	);
}

function ShootingStar({ size, color }: { size: Size; color: string }) {
	const run = useSharedValue(0);
	useEffect(() => {
		run.value = withRepeat(
			withSequence(
				withDelay(
					7_000,
					withTiming(1, { duration: 900, easing: Easing.in(Easing.quad) }),
				),
				withTiming(0, { duration: 0 }),
			),
			-1,
		);
		return () => cancelAnimation(run);
	}, [run]);
	const style = useAnimatedStyle(() => ({
		opacity: run.value > 0 && run.value < 1 ? Math.sin(run.value * Math.PI) : 0,
		transform: [
			{ translateX: size.width * 0.85 - run.value * size.width * 0.6 },
			{ translateY: size.height * 0.08 + run.value * size.height * 0.22 },
			{ rotate: "-32deg" },
		],
	}));
	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					width: 90,
					height: 2,
					borderRadius: 2,
					backgroundColor: color,
				},
				style,
			]}
		/>
	);
}

const Scene = memo(function Scene({
	wallpaper,
	mode,
	size,
	still,
}: {
	wallpaper: keyof typeof scenes;
	mode: Mode;
	size: Size;
	still: boolean;
}) {
	const { parts } = scenes[wallpaper][mode];
	const area = size.width * size.height;
	// Fewer particles on small previews, so the swatches stay cheap.
	const density = Math.max(0.25, Math.min(1, area / (390 * 700)));
	if (wallpaper === "drift" || wallpaper === "haze")
		return (
			<>
				{parts.map((color, index) => (
					<Blob
						key={color}
						size={size}
						color={color}
						index={index}
						still={still}
					/>
				))}
			</>
		);
	if (wallpaper === "stars" || wallpaper === "fireflies")
		return (
			<>
				{Array.from({ length: Math.round(46 * density) }, (_, index) => (
					<Star
						key={index}
						size={size}
						index={index}
						color={parts[index % parts.length] ?? parts[0]}
						still={still}
					/>
				))}
				{wallpaper === "stars" && !still && density > 0.5 && (
					<ShootingStar size={size} color={parts[0]} />
				)}
			</>
		);
	return (
		<>
			{Array.from({ length: Math.round(14 * density) }, (_, index) => (
				<Riser
					key={index}
					size={size}
					index={index}
					color={parts[index % parts.length] ?? parts[0]}
					kind={wallpaper === "hearts" ? "heart" : "bubble"}
					still={still}
				/>
			))}
		</>
	);
});

// Keyed by the private URI so a previous chat’s photo can't flash when the route changes.
function PhotoWallpaper({
	uri,
	thumbhash,
	dim,
}: {
	uri: string;
	thumbhash?: string;
	dim: number;
}) {
	const { colors } = useTheme();
	const [image, setImage] = useState(() => wallpaperCache.peek(uri));
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let active = true;
		void wallpaperCache.warm(uri).then((result) => {
			if (!active) return;
			if (result) setImage(result);
			else setFailed(true);
		});
		return () => {
			active = false;
		};
	}, [uri]);
	if (failed) return null; // A missing image should show the normal conversation color.
	return (
		<>
			<Image
				source={image ?? (thumbhash ? { thumbhash } : null)}
				contentFit="cover"
				transition={0}
				onError={() => {
					if (!image) return;
					wallpaperCache.forget(uri);
					setFailed(true);
				}}
				style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface }]}
			/>
			{(image || thumbhash) && (
				<View
					style={[
						StyleSheet.absoluteFill,
						{ backgroundColor: `rgba(0,0,0,${dim})` },
					]}
				/>
			)}
		</>
	);
}

export default function ConversationWallpaper(props: WallpaperProps) {
	const scenic = usePreferencesStore((state) => isLandscape(state.appTheme));
	if (scenic && (!props.theme || props.theme === "wave") && !props.wallpaper) {
		return <HorizonLandscape position="chat" />;
	}
	return <CustomWallpaper {...props} />;
}

function CustomWallpaper({
	wallpaper,
	theme = "wave",
	animate = false,
	image,
	sharedImage,
	thumbhash,
	dim,
	still = false,
}: WallpaperProps) {
	const { dark, colors } = useTheme();
	const reduceMotion = useReducedMotion();
	const [size, setSize] = useState<Size | null>(null);
	// Tallest height this layer has ever had (keyboard closed). The keyboard
	// shrinks the chat area on every open/close, and resizing the layer makes
	// expo-image drop the photo and reload it at the new size — the screen
	// flashes black until it comes back. Freezing the layer at its full height
	// keeps the image at one size, so the keyboard can resize everything else
	// around it without ever touching the background.
	const [fullHeight, setFullHeight] = useState<number | null>(null);
	const mode: Mode = dark ? "dark" : "light";
	const onLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		if (!size || size.width !== width || size.height !== height)
			setSize({ width, height });
		setFullHeight((current) =>
			current === null || height > current ? height : current,
		);
	};
	const selected = wallpaper ?? "plain";
	const themed = !wallpaper && isAnimatedChatTheme(theme) ? theme : null;
	const scene =
		selected in scenes ? scenes[selected as keyof typeof scenes] : null;
	const artwork =
		selected in wallpaperColors
			? wallpaperColors[selected as keyof typeof wallpaperColors][mode]
			: null;
	const photo = wallpaper === "photo" ? privateWallpaperUri(image) : undefined;
	const sharedPhoto = wallpaper === "photo" ? sharedImage : undefined;
	return (
		<Animated.View
			key={themed ?? selected}
			accessible={false}
			pointerEvents="none"
			onLayout={onLayout}
			entering={
				animate && !photo && !reduceMotion ? FadeIn.duration(200) : undefined
			}
			style={[
				fullHeight === null
					? StyleSheet.absoluteFill
					: {
							position: "absolute",
							top: 0,
							left: 0,
							right: 0,
							height: fullHeight,
						},
				{
					overflow: "hidden",
					backgroundColor:
						scene?.[mode].base ?? artwork?.base ?? colors.background,
				},
			]}
		>
			{themed ? (
				<AnimatedThemeBackdrop theme={themed} still={still || reduceMotion} />
			) : sharedPhoto ? (
				<>
					<Image
						key={sharedPhoto}
						source={{
							uri: `${env.serverUrl}${sharedPhoto}`,
							headers: authHeaders(),
						}}
						recyclingKey={sharedPhoto}
						cachePolicy="memory"
						contentFit="cover"
						transition={140}
						style={StyleSheet.absoluteFill}
					/>
					<View
						style={[
							StyleSheet.absoluteFill,
							{ backgroundColor: `rgba(0,0,0,${dim ?? 0.2})` },
						]}
					/>
				</>
			) : photo ? (
				<PhotoWallpaper
					key={photo}
					uri={photo}
					thumbhash={thumbhash}
					dim={dim ?? 0.2}
				/>
			) : scene && size ? (
				<Scene
					wallpaper={selected as keyof typeof scenes}
					mode={mode}
					size={size}
					still={still || reduceMotion}
				/>
			) : artwork ? (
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
			) : wallpaper === "photo" ? (
				<View className="flex-1 items-center justify-center">
					<Ionicons name="image-outline" size={18} color={colors.subtle} />
				</View>
			) : null}
		</Animated.View>
	);
}

type WallpaperProps = {
	wallpaper?: ChatWallpaper;
	theme?: ChatTheme;
	animate?: boolean;
	/** The saved photo for the "photo" wallpaper. */
	image?: string;
	sharedImage?: string;
	thumbhash?: string;
	dim?: number;
	/** Hold animated wallpapers still, as in small previews. */
	still?: boolean;
};
