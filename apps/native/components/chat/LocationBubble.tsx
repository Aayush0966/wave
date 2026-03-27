import Ionicons from "@expo/vector-icons/Ionicons";
import { parseLocationUri } from "@wave/db/schemas/location.schemas";
import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { mapViewport } from "@/lib/location-map";

const HEIGHT = 148;
const WIDTH = 236;
const tileHeaders = {
	"User-Agent": "Wave (+https://github.com/Aayush0966/wave)",
};

/** Opens a pin in the phone's maps app, with a web map as the fallback. */
export function openInMaps(
	latitude: number,
	longitude: number,
	label?: string | null,
) {
	const name = encodeURIComponent(label || "Shared location");
	const native =
		Platform.OS === "ios"
			? `maps://?ll=${latitude},${longitude}&q=${name}`
			: `geo:${latitude},${longitude}?q=${latitude},${longitude}(${name})`;
	const web = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
	void Linking.openURL(native).catch(() =>
		Linking.openURL(web).catch(() => {}),
	);
}

/** Turn-by-turn directions to a pin in the default maps app. */
export function directionsTo(latitude: number, longitude: number) {
	const url =
		Platform.OS === "ios"
			? `maps://?daddr=${latitude},${longitude}`
			: `google.navigation:q=${latitude},${longitude}`;
	void Linking.openURL(url).catch(() =>
		Linking.openURL(
			`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`,
		).catch(() => {}),
	);
}

export const accuracyLabel = (meters: number | null | undefined) =>
	meters == null
		? null
		: meters < 1000
			? `±${Math.max(1, Math.round(meters))} m`
			: `±${(meters / 1000).toFixed(1)} km`;

/** A dropped pin: a still map preview, the place's name and how precise the fix was. */
export default function LocationBubble({
	uri,
	label,
	foreground,
	muted,
}: {
	uri: string;
	label: string | null;
	foreground: string;
	muted: string;
}) {
	const pin = parseLocationUri(uri);
	const [failed, setFailed] = useState(false);
	if (!pin)
		return (
			<Text variant="caption" style={{ color: muted, padding: 10 }}>
				Location unavailable
			</Text>
		);
	const viewport = mapViewport([pin], WIDTH, { height: HEIGHT + 20 });
	const center = viewport?.pins[0];
	const accuracy = accuracyLabel(pin.accuracy);
	const ring =
		viewport && pin.accuracy && pin.accuracy > 5
			? Math.min(
					HEIGHT / 2,
					viewport.metersToPixels(pin.accuracy, pin.latitude),
				)
			: 0;
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={`${label || "Shared location"}${accuracy ? `, accurate to ${accuracy}` : ""}`}
			accessibilityHint="Opens it in maps"
			onPress={() => {
				haptics.tap();
				openInMaps(pin.latitude, pin.longitude, label);
			}}
			style={{ width: WIDTH }}
		>
			<View
				style={{
					width: WIDTH,
					height: HEIGHT,
					borderRadius: 16,
					overflow: "hidden",
					backgroundColor: "#E5E3DF",
				}}
			>
				{viewport?.tiles.map((tile) => (
					<Image
						key={tile.key}
						source={{ uri: tile.uri, headers: tileHeaders }}
						cachePolicy="memory-disk"
						recyclingKey={tile.key}
						transition={120}
						accessible={false}
						onError={() => setFailed(true)}
						style={{
							position: "absolute",
							width: viewport.tilePixels,
							height: viewport.tilePixels,
							left: tile.left,
							top: tile.top,
						}}
					/>
				))}
				{center && ring > 10 && (
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							left: center.x - ring,
							top: center.y - ring,
							width: ring * 2,
							height: ring * 2,
							borderRadius: ring,
							backgroundColor: "rgba(220,38,38,0.12)",
							borderWidth: 1,
							borderColor: "rgba(220,38,38,0.4)",
						}}
					/>
				)}
				{center && (
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							left: center.x - 16,
							top: center.y - 32,
							width: 32,
							height: 32,
							alignItems: "center",
						}}
					>
						<Ionicons name="location-sharp" size={32} color="#DC2626" />
					</View>
				)}
				{failed && (
					<View className="absolute inset-0 items-center justify-center">
						<Ionicons name="map-outline" size={28} color="#78716C" />
					</View>
				)}
			</View>
			<View className="flex-row items-center gap-1.5 px-1.5 pt-1.5">
				<Ionicons name="navigate" size={13} color={foreground} />
				<Text
					variant="label"
					numberOfLines={2}
					className="flex-1"
					style={{ color: foreground }}
				>
					{label || "Shared location"}
				</Text>
			</View>
			{accuracy && (
				<Text variant="meta" className="px-1.5" style={{ color: muted }}>
					{pin.accuracy != null && pin.accuracy <= 20
						? `Precise · ${accuracy}`
						: `Approximate · ${accuracy}`}
				</Text>
			)}
		</Pressable>
	);
}
