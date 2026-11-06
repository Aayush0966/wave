import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Polyline } from "react-native-svg";
import { Avatar } from "@/components/ui/Avatar";
import { Text } from "@/components/ui/Text";
import {
	type Coordinates,
	mapHeight,
	mapViewport,
	maxMapZoom,
	minMapZoom,
} from "@/lib/location-map";
import { useTheme } from "@/lib/theme";

const tileHeaders = {
	"User-Agent": "Wave (+https://github.com/Aayush0966/wave)",
};

export const locationColors = { own: "#0F766E", peer: "#1D4ED8" };

export type MapPinPoint = Coordinates & {
	person: keyof typeof locationColors;
	name: string;
	image?: string | null;
	/** Meters of uncertainty; drawn as a soft circle around the pin. */
	accuracy?: number | null;
	/** Direction of travel in degrees, shown only while moving. */
	heading?: number | null;
	speed?: number | null;
};

export type MapPlace = Coordinates & {
	id: string;
	name: string;
	emoji: string;
	radius: number;
};

type MapRoute = {
	points: Coordinates[];
	segments: { key: string; points: Coordinates[] }[];
	color: string;
};

function RouteCursor({
	x,
	y,
	color,
	slide,
}: {
	x: number;
	y: number;
	color: string;
	slide: boolean;
}) {
	const left = useSharedValue(x);
	const top = useSharedValue(y);
	useEffect(() => {
		left.value = slide ? withTiming(x, { duration: 190 }) : x;
		top.value = slide ? withTiming(y, { duration: 190 }) : y;
	}, [left, slide, top, x, y]);
	const position = useAnimatedStyle(() => ({
		transform: [
			{ translateX: left.value - 10 },
			{ translateY: top.value - 10 },
		],
	}));
	return (
		<Animated.View
			pointerEvents="none"
			style={[
				{
					position: "absolute",
					width: 20,
					height: 20,
					borderRadius: 10,
					borderWidth: 3,
					borderColor: "#FFFFFF",
					backgroundColor: color,
					elevation: 4,
				},
				position,
			]}
		/>
	);
}

function MapControl({
	icon,
	label,
	disabled = false,
	onPress,
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	label: string;
	disabled?: boolean;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			className="h-9 w-9 items-center justify-center active:bg-raised"
			style={{ opacity: disabled ? 0.38 : 1 }}
		>
			<Ionicons name={icon} size={18} color={colors.foreground} />
		</Pressable>
	);
}

export function LiveLocationMap({
	points,
	places = [],
	height = mapHeight,
	route,
	cursor,
	cursorLabel,
	slideCursor = false,
}: {
	points: MapPinPoint[];
	places?: MapPlace[];
	height?: number;
	route?: MapRoute;
	cursor?: Coordinates;
	cursorLabel?: string;
	slideCursor?: boolean;
}) {
	const { colors } = useTheme();
	const [width, setWidth] = useState(0);
	const [failedTile, setFailedTile] = useState<string>();
	const [zoomDelta, setZoomDelta] = useState(0);
	const [pan, setPan] = useState({ x: 0, y: 0 });
	const panStart = useRef({ x: 0, y: 0 });
	const pointCount = points.length;

	// Reset manual pan/zoom only when the number of visible pins changes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentional reset on pin count change
	useEffect(() => {
		setPan({ x: 0, y: 0 });
		setZoomDelta(0);
	}, [pointCount]);

	const viewport = useMemo(
		() =>
			mapViewport(points, width, {
				zoomDelta,
				panX: pan.x,
				panY: pan.y,
				height,
				fitPoints: route?.points,
			}),
		[points, width, zoomDelta, pan.x, pan.y, height, route],
	);
	const routePaths = useMemo(
		() =>
			viewport &&
			route?.segments.map(({ key, points }) => ({
				key,
				path: points.map(viewport.toPixel),
			})),
		[route, viewport],
	);
	const cursorPixel = cursor && viewport?.toPixel(cursor);
	const [start, end] = viewport?.pins ?? [];
	const dx = start && end ? end.x - start.x : 0;
	const dy = start && end ? end.y - start.y : 0;
	const length = Math.hypot(dx, dy);
	const adjusted = pan.x !== 0 || pan.y !== 0 || zoomDelta !== 0;

	const updatePan = (tx: number, ty: number) => {
		setPan({ x: panStart.current.x + tx, y: panStart.current.y + ty });
	};
	const startPan = () => {
		panStart.current = pan;
	};
	const zoomBy = (step: number) => {
		if (!viewport) return;
		const nextZoom = Math.max(
			minMapZoom,
			Math.min(maxMapZoom, viewport.zoom + step),
		);
		const actualStep = nextZoom - viewport.zoom;
		if (!actualStep) return;
		const factor = 2 ** actualStep;
		setPan((current) => ({ x: current.x * factor, y: current.y * factor }));
		setZoomDelta(nextZoom - viewport.baseZoom);
	};

	const drag = Gesture.Pan()
		.minDistance(4)
		.onStart(() => {
			runOnJS(startPan)();
		})
		.onUpdate((event) => {
			runOnJS(updatePan)(event.translationX, event.translationY);
		});
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.onEnd(() => {
			runOnJS(zoomBy)(1);
		});
	const gestures = Gesture.Simultaneous(drag, doubleTap);

	return (
		<GestureDetector gesture={gestures}>
			<View
				className="overflow-hidden rounded-2xl border border-border bg-raised"
				style={{ height }}
				onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
			>
				{viewport?.tiles.map((tile) => (
					<Image
						key={tile.key}
						source={{ uri: tile.uri, headers: tileHeaders }}
						cachePolicy="memory-disk"
						transition={120}
						accessible={false}
						onError={() => setFailedTile(tile.uri)}
						onLoad={() =>
							setFailedTile((failed) =>
								failed === tile.uri ? undefined : failed,
							)
						}
						style={{
							position: "absolute",
							width: viewport.tilePixels,
							height: viewport.tilePixels,
							left: tile.left,
							top: tile.top,
						}}
					/>
				))}
				{route && routePaths && (
					<View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
						<Svg width={width} height={height}>
							{routePaths.map(({ path, key }) => {
								const origin = path[0];
								if (!origin) return null;
								if (path.length === 1)
									return (
										<Circle
											key={key}
											cx={origin.x}
											cy={origin.y}
											r={4}
											fill={route.color}
											stroke="#FFFFFF"
											strokeWidth={2}
										/>
									);
								const line = path.map(({ x, y }) => `${x},${y}`).join(" ");
								return (
									<Fragment key={key}>
										<Polyline
											points={line}
											fill="none"
											stroke="#FFFFFF"
											strokeWidth={7}
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
										<Polyline
											points={line}
											fill="none"
											stroke={route.color}
											strokeWidth={4}
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</Fragment>
								);
							})}
						</Svg>
					</View>
				)}
				{cursorPixel && route && (
					<RouteCursor
						{...cursorPixel}
						color={route.color}
						slide={slideCursor}
					/>
				)}
				{viewport &&
					places.map((place) => {
						const center = viewport.toPixel(place);
						const radius = Math.max(
							10,
							viewport.metersToPixels(place.radius, place.latitude),
						);
						if (
							center.x + radius < 0 ||
							center.x - radius > width ||
							center.y + radius < 0 ||
							center.y - radius > height
						)
							return null;
						return (
							<View
								key={place.id}
								pointerEvents="none"
								style={{
									position: "absolute",
									left: center.x - radius,
									top: center.y - radius,
									width: radius * 2,
									height: radius * 2,
									borderRadius: radius,
									borderWidth: 1.5,
									borderStyle: "dashed",
									borderColor: colors.accent,
									backgroundColor: `${colors.accent}14`,
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								<Text style={{ fontSize: 16, lineHeight: 20 }}>
									{place.emoji}
								</Text>
								{radius > 34 && (
									<Text
										variant="meta"
										numberOfLines={1}
										style={{ color: colors.accentInk }}
									>
										{place.name}
									</Text>
								)}
							</View>
						);
					})}
				{cursorPixel &&
					cursorLabel &&
					cursorPixel.x >= 0 &&
					cursorPixel.x <= width &&
					cursorPixel.y >= 0 &&
					cursorPixel.y <= height && (
						<View
							pointerEvents="none"
							style={{
								position: "absolute",
								top:
									cursorPixel.y > 46 ? cursorPixel.y - 45 : cursorPixel.y + 12,
								left: Math.max(6, Math.min(width - 190, cursorPixel.x - 70)),
								width: 140,
								alignItems: "center",
							}}
						>
							<View className="rounded-xl border border-border bg-surface px-2 py-1">
								<Text variant="meta" numberOfLines={1}>
									{cursorLabel}
								</Text>
							</View>
						</View>
					)}
				{viewport?.pins.map(({ x, y }, index) => {
					const point = points[index];
					if (!point?.accuracy || point.accuracy < 4) return null;
					const radius = viewport.metersToPixels(
						point.accuracy,
						point.latitude,
					);
					if (radius < 14) return null;
					const color = locationColors[point.person];
					return (
						<View
							key={`accuracy-${point.person}`}
							pointerEvents="none"
							style={{
								position: "absolute",
								left: x - radius,
								top: y - radius,
								width: radius * 2,
								height: radius * 2,
								borderRadius: radius,
								backgroundColor: `${color}22`,
								borderWidth: 1,
								borderColor: `${color}66`,
							}}
						/>
					);
				})}
				{start && end && length > 0 && (
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							width: length,
							height: 2.5,
							left: (start.x + end.x - length) / 2,
							top: (start.y + end.y) / 2 - 1.25,
							backgroundColor: colors.accent,
							opacity: 0.75,
							transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
						}}
					/>
				)}
				{viewport?.pins.map(({ x, y }, index) => {
					const point = points[index];
					if (!point) return null;
					const close = !!end && length < 34;
					const offset = close ? (index === 0 ? -10 : 10) : 0;
					const color = locationColors[point.person];
					const shortName =
						point.person === "own"
							? "You"
							: point.name.trim().split(/\s+/)[0] || "Friend";
					return (
						<View
							key={point.person}
							pointerEvents="none"
							style={{
								position: "absolute",
								left: x + offset - 28,
								top: y - 20,
								width: 56,
								alignItems: "center",
								zIndex: point.person === "own" ? 2 : 1,
							}}
						>
							{point.heading != null && (point.speed ?? 0) > 0.7 && (
								<View
									style={{
										position: "absolute",
										top: -6,
										left: 0,
										width: 56,
										height: 52,
										alignItems: "center",
										transform: [{ rotate: `${point.heading}deg` }],
									}}
								>
									<Ionicons name="caret-up" size={14} color={color} />
								</View>
							)}
							<View
								style={{
									padding: 2.5,
									borderRadius: 999,
									backgroundColor: color,
									borderWidth: 2,
									borderColor: "#FFFFFF",
									shadowColor: "#000",
									shadowOpacity: 0.28,
									shadowRadius: 5,
									shadowOffset: { width: 0, height: 2 },
									elevation: 5,
								}}
							>
								<Avatar name={point.name} image={point.image} size="sm" />
							</View>
							<View
								style={{
									marginTop: 3,
									paddingHorizontal: 6,
									paddingVertical: 1.5,
									borderRadius: 999,
									backgroundColor: color,
								}}
							>
								<Text
									variant="meta"
									numberOfLines={1}
									style={{ color: "#FFFFFF", fontSize: 10, lineHeight: 13 }}
								>
									{shortName}
								</Text>
							</View>
						</View>
					);
				})}
				<View
					className="absolute top-2.5 right-2.5 overflow-hidden rounded-xl border border-border bg-surface"
					style={{
						shadowColor: "#000",
						shadowOpacity: 0.14,
						shadowRadius: 8,
						shadowOffset: { width: 0, height: 2 },
						elevation: 4,
					}}
				>
					<MapControl
						icon="add"
						label="Zoom in"
						disabled={!viewport?.canZoomIn}
						onPress={() => zoomBy(1)}
					/>
					<View className="h-px bg-border" />
					<MapControl
						icon="remove"
						label="Zoom out"
						disabled={!viewport?.canZoomOut}
						onPress={() => zoomBy(-1)}
					/>
					{adjusted && (
						<>
							<View className="h-px bg-border" />
							<MapControl
								icon="locate-outline"
								label="Recenter map"
								onPress={() => {
									setPan({ x: 0, y: 0 });
									setZoomDelta(0);
								}}
							/>
						</>
					)}
				</View>
				{viewport?.tiles.some((tile) => tile.uri === failedTile) && (
					<Text
						variant="meta"
						className="absolute top-2.5 left-2.5 rounded-md bg-surface px-2 py-1"
					>
						Map tiles unavailable
					</Text>
				)}
				{!!viewport?.tiles.length && (
					<Text
						variant="meta"
						accessibilityRole="link"
						className="absolute right-0 bottom-0 rounded-tl-md bg-surface/90 px-2 py-0.5"
						onPress={() =>
							void Linking.openURL(
								"https://www.openstreetmap.org/copyright",
							).catch(() => {})
						}
					>
						© OpenStreetMap contributors
					</Text>
				)}
			</View>
		</GestureDetector>
	);
}
