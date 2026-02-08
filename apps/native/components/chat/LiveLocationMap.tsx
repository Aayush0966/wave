import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useState } from "react";
import { Linking, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";

const zoom = 14;
const tileSize = 256;
const tileCount = 2 ** zoom;
const mapHeight = 168;
const maxLatitude = (Math.atan(Math.sinh(Math.PI)) * 180) / Math.PI;
const tileHeaders = {
	"User-Agent": "Wave (+https://github.com/Aayush0966/wave)",
};

function visibleTiles(latitude: number, longitude: number, width: number) {
	if (width === 0 || Math.abs(latitude) > maxLatitude) return [];

	const radians = (latitude * Math.PI) / 180;
	const x = ((longitude + 180) / 360) * tileCount;
	const mercatorY = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2;
	const y = Math.max(0, Math.min(tileCount - 1e-8, mercatorY * tileCount));
	const left = x * tileSize - width / 2;
	const top = y * tileSize - mapHeight / 2;
	const tiles = [];

	for (
		let col = Math.floor(left / tileSize);
		col * tileSize < left + width;
		col++
	) {
		for (
			let row = Math.floor(top / tileSize);
			row * tileSize < top + mapHeight;
			row++
		) {
			if (row < 0 || row >= tileCount) continue;
			const wrappedCol = ((col % tileCount) + tileCount) % tileCount;
			tiles.push({
				key: `${col}/${row}`,
				uri: `https://tile.openstreetmap.org/${zoom}/${wrappedCol}/${row}.png`,
				left: Math.round(col * tileSize - left),
				top: Math.round(row * tileSize - top),
				center: col === Math.floor(x) && row === Math.floor(y),
			});
		}
	}
	return tiles;
}

export function LiveLocationMap({
	latitude,
	longitude,
}: {
	latitude: number;
	longitude: number;
}) {
	const [width, setWidth] = useState(0);
	const [failedTile, setFailedTile] = useState<string>();
	const tiles = visibleTiles(latitude, longitude, width);
	const center = tiles.find((tile) => tile.center);
	const unavailable =
		Math.abs(latitude) > maxLatitude || (center && failedTile === center.uri);

	return (
		<Animated.View
			entering={FadeIn.duration(220)}
			className="overflow-hidden rounded-2xl border border-border bg-raised"
			style={{ height: mapHeight }}
			onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
		>
			{tiles.map((tile) => (
				<Image
					key={tile.key}
					source={{ uri: tile.uri, headers: tileHeaders }}
					cachePolicy="memory-disk"
					transition={150}
					accessible={false}
					onError={tile.center ? () => setFailedTile(tile.uri) : undefined}
					onLoad={tile.center ? () => setFailedTile(undefined) : undefined}
					style={{
						position: "absolute",
						width: tileSize,
						height: tileSize,
						left: tile.left,
						top: tile.top,
					}}
				/>
			))}
			<View
				pointerEvents="none"
				className="absolute inset-0 items-center justify-center"
			>
				{unavailable ? (
					<Text variant="caption" className="rounded-lg bg-surface px-3 py-2">
						Map preview unavailable
					</Text>
				) : center ? (
					<View
						className="rounded-full border-2 border-white bg-[#0F766E] p-1.5"
						style={{ transform: [{ translateY: -17 }] }}
					>
						<Ionicons name="location" size={20} color="white" />
					</View>
				) : null}
			</View>
			{!!tiles.length && (
				<Text
					variant="meta"
					accessibilityRole="link"
					className="absolute right-0 bottom-0 rounded-tl-md bg-surface px-2 py-0.5"
					onPress={() => {
						void Linking.openURL(
							"https://www.openstreetmap.org/copyright",
						).catch(() => {});
					}}
				>
					© OpenStreetMap contributors
				</Text>
			)}
		</Animated.View>
	);
}
