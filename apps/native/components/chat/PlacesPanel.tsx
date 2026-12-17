import Ionicons from "@expo/vector-icons/Ionicons";
import { metersBetween, PLACE_RADIUS } from "@wave/db/schemas/location.schemas";
import { useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import type { Coordinates } from "@/lib/location-map";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const EMOJIS = ["🏠", "🏢", "🎓", "🏋️", "☕", "🛒", "❤️", "📍"];
const RADII = [75, PLACE_RADIUS.default, 250, 500];

export type SavedPlace = {
	id: string;
	name: string;
	emoji: string;
	radius: number;
	alerts: boolean;
	latitude: number;
	longitude: number;
};

const radiusLabel = (meters: number) =>
	meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;

/**
 * Places you both care about. When either of you is sharing live, the other gets
 * a quiet "Arrived at Home" or "Left Work" when you cross one.
 */
export default function PlacesPanel({
	chatId,
	places,
	here,
	peerName,
}: {
	chatId: string;
	places: SavedPlace[];
	/** Your current fix; new places are dropped here. */
	here: (Coordinates & { accuracy?: number | null }) | null;
	peerName: string;
}) {
	const { colors } = useTheme();
	const utils = trpc.useUtils();
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const [emoji, setEmoji] = useState<string>("🏠");
	const [radius, setRadius] = useState<number>(PLACE_RADIUS.default);
	const refresh = () => void utils.location.places.invalidate({ chatId });
	const save = trpc.location.savePlace.useMutation({
		onSuccess: () => {
			haptics.send();
			setAdding(false);
			setName("");
			refresh();
		},
		onError: (error) => toast.error(error.message),
	});
	const remove = trpc.location.removePlace.useMutation({
		onSuccess: refresh,
		onError: (error) => toast.error(error.message),
	});
	const nearby = here
		? places.find((place) => metersBetween(place, here) <= place.radius)
		: undefined;
	// A blurry fix would pin the place in the wrong spot; ask for a better one first.
	const tooBlurry = !!here?.accuracy && here.accuracy > 60;

	return (
		<View className="gap-2 rounded-xl bg-raised p-3">
			<View className="flex-row items-center justify-between">
				<View className="flex-1">
					<Text variant="label">Places</Text>
					<Text variant="caption" tone="muted">
						Get a heads-up when either of you arrives or leaves.
					</Text>
				</View>
				{!adding && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Add a place"
						disabled={!here}
						onPress={() => {
							haptics.tap();
							setAdding(true);
						}}
						className="h-9 flex-row items-center gap-1 rounded-full bg-surface px-3 active:opacity-70"
						style={{ opacity: here ? 1 : 0.45 }}
					>
						<Ionicons name="add" size={16} color={colors.accentInk} />
						<Text variant="meta" style={{ color: colors.accentInk }}>
							Add here
						</Text>
					</Pressable>
				)}
			</View>

			{places.map((place) => (
				<Animated.View
					key={place.id}
					entering={FadeIn.duration(160)}
					exiting={FadeOut.duration(120)}
					layout={LinearTransition.duration(180)}
				>
					<View className="flex-row items-center gap-3 rounded-lg bg-surface px-3 py-2">
						<Text style={{ fontSize: 20 }}>{place.emoji}</Text>
						<View className="flex-1">
							<Text variant="label" numberOfLines={1}>
								{place.name}
								{nearby?.id === place.id ? " · You're here" : ""}
							</Text>
							<Text variant="meta" tone="muted">
								{radiusLabel(place.radius)} around ·{" "}
								{place.alerts ? "Alerts on" : "Alerts off"}
							</Text>
						</View>
						<Switch
							accessibilityLabel={`Arrival alerts for ${place.name}`}
							value={place.alerts}
							onValueChange={(alerts) => {
								haptics.tap();
								save.mutate({ ...place, chatId, alerts });
							}}
							trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
							thumbColor="#FFFFFF"
							ios_backgroundColor={colors.raised}
						/>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`Remove ${place.name}`}
							hitSlop={8}
							onPress={() => remove.mutate({ id: place.id })}
						>
							<Ionicons name="trash-outline" size={18} color={colors.subtle} />
						</Pressable>
					</View>
				</Animated.View>
			))}

			{adding && here && (
				<Animated.View
					entering={FadeIn.duration(180)}
					layout={LinearTransition.duration(180)}
					className="gap-2.5 rounded-lg bg-surface p-3"
				>
					<View className="flex-row flex-wrap gap-1.5">
						{EMOJIS.map((item) => (
							<Pressable
								key={item}
								accessibilityRole="button"
								accessibilityState={{ selected: item === emoji }}
								onPress={() => setEmoji(item)}
								className="h-9 w-9 items-center justify-center rounded-full"
								style={{
									backgroundColor:
										item === emoji ? colors.accentSoft : "transparent",
								}}
							>
								<Text style={{ fontSize: 18 }}>{item}</Text>
							</Pressable>
						))}
					</View>
					<TextInput
						value={name}
						onChangeText={setName}
						placeholder="Home, Work, Gym…"
						placeholderTextColor={colors.subtle}
						maxLength={40}
						autoFocus
						accessibilityLabel="Place name"
						className="h-11 rounded-md border border-border px-3 font-sans text-base text-foreground"
					/>
					<View className="flex-row gap-1.5">
						{RADII.map((value) => (
							<Pressable
								key={value}
								accessibilityRole="button"
								accessibilityState={{ selected: value === radius }}
								onPress={() => setRadius(value)}
								className="h-8 flex-1 items-center justify-center rounded-full"
								style={{
									backgroundColor:
										value === radius ? colors.bubbleOwn : colors.raised,
								}}
							>
								<Text
									variant="meta"
									style={{
										color:
											value === radius
												? colors.bubbleOwnForeground
												: colors.foreground,
									}}
								>
									{radiusLabel(value)}
								</Text>
							</Pressable>
						))}
					</View>
					<Text variant="meta" tone={tooBlurry ? "danger" : "muted"}>
						{tooBlurry
							? `Your fix is only accurate to ±${Math.round(here.accuracy ?? 0)} m. Refresh GPS outside or by a window for a precise pin.`
							: `Pinned at your current spot. ${peerName} sees it too.`}
					</Text>
					<View className="flex-row gap-2">
						<View className="flex-1">
							<Button
								label="Cancel"
								compact
								variant="secondary"
								onPress={() => setAdding(false)}
							/>
						</View>
						<View className="flex-1">
							<Button
								label="Save place"
								compact
								pending={save.isPending}
								disabled={!name.trim()}
								onPress={() =>
									save.mutate({
										chatId,
										name: name.trim(),
										emoji,
										radius,
										alerts: true,
										latitude: here.latitude,
										longitude: here.longitude,
									})
								}
							/>
						</View>
					</View>
				</Animated.View>
			)}
		</View>
	);
}
