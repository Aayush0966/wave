import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useState } from "react";
import { Linking, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { type Coordinates, mapHeight, mapViewport } from "@/lib/location-map";

const tileHeaders = {
	"User-Agent": "Wave (+https://github.com/Aayush0966/wave)",
};

export const locationColors = { own: "#0F766E", peer: "#1D4ED8" };

export function LiveLocationMap({
	points,
}: {
	points: (Coordinates & { person: keyof typeof locationColors })[];
}) {
	const [width, setWidth] = useState(0);
	const [failedTile, setFailedTile] = useState<string>();
	const viewport = mapViewport(points, width);
	const [start, end] = viewport?.pins ?? [];
	const dx = start && end ? end.x - start.x : 0;
	const dy = start && end ? end.y - start.y : 0;
	const length = Math.hypot(dx, dy);
	return (
		<View
			className="overflow-hidden rounded-2xl border border-border bg-raised"
			style={{ height: mapHeight }}
			onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
		>
			{viewport?.tiles.map((tile) => (
				<Image
					key={tile.key}
					source={{ uri: tile.uri, headers: tileHeaders }}
					cachePolicy="memory-disk"
					transition={150}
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
			{start && end && length > 0 && (
				<View
					pointerEvents="none"
					style={{
						position: "absolute",
						width: length,
						height: 2,
						left: (start.x + end.x - length) / 2,
						top: (start.y + end.y) / 2 - 1,
						backgroundColor: "#334155",
						transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
					}}
				/>
			)}
			{viewport?.pins.map(({ x, y }, index) => {
				const point = points[index];
				if (!point) return null;
				const size = end && length < 18 && index === 1 ? 16 : 28;
				return (
					<View
						key={point.person}
						pointerEvents="none"
						className="absolute items-center justify-center rounded-full border-2 border-white"
						style={{
							left: x - size / 2,
							top: y - size / 2,
							width: size,
							height: size,
							backgroundColor: locationColors[point.person],
						}}
					>
						<Ionicons
							name={point.person === "own" ? "navigate" : "person"}
							color="white"
							size={size === 16 ? 8 : 13}
						/>
					</View>
				);
			})}
			{viewport?.tiles.some((tile) => tile.uri === failedTile) && (
				<Text
					variant="meta"
					className="absolute top-2 left-2 rounded-md bg-surface px-2 py-1"
				>
					Map tiles unavailable
				</Text>
			)}
			{!!viewport?.tiles.length && (
				<Text
					variant="meta"
					accessibilityRole="link"
					className="absolute right-0 bottom-0 rounded-tl-md bg-surface px-2 py-0.5"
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
	);
}
