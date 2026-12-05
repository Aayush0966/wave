import { isRunningInExpoGo } from "expo";
import * as Location from "expo-location";
import { useState } from "react";
import {
	Linking,
	Platform,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { shareLiveLocation, stopSharingLocation } from "@/lib/live-location";
import { type Coordinates, distanceMiles } from "@/lib/location-map";
import { trpc } from "@/lib/trpc-client";
import { LiveLocationMap, locationColors } from "./LiveLocationMap";

export type LocationMode = "share" | "map";
type Sample = Coordinates & { sampledAt: string };
const distanceFormat = new Intl.NumberFormat(undefined, {
	maximumFractionDigits: 1,
});

export default function LiveLocationSheet({
	chatId,
	userId,
	name,
	mode,
	onClose,
}: {
	chatId: string;
	userId: string;
	name: string;
	mode: LocationMode;
	onClose: () => void;
}) {
	const canShare = !isRunningInExpoGo();
	const viewing = mode === "map";
	const status = trpc.location.status.useQuery(
		{ chatId },
		{
			enabled: viewing || canShare,
			meta: { showErrorToast: false },
			refetchInterval: 10_000,
			retry: false,
			gcTime: 0,
			staleTime: 0,
			refetchOnMount: "always",
		},
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [localPosition, setLocalPosition] = useState<Sample | null>(null);
	const { height } = useWindowDimensions();
	const now = useNow(1000);
	const active = <T extends { expiresAt: string | null }>(
		share: T | null | undefined,
	) =>
		share && (!share.expiresAt || Date.parse(share.expiresAt) > now)
			? share
			: null;
	const own = active(status.data?.own);
	const peer = active(status.data?.peer);
	const myPoint = own?.sampledAt ? own : localPosition;
	const points = [
		...(myPoint ? [{ ...myPoint, person: "own" as const }] : []),
		...(peer ? [{ ...peer, person: "peer" as const }] : []),
	];
	const distance = myPoint && peer ? distanceMiles(myPoint, peer) : null;
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		setError("");
		try {
			await work();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Please try again.");
		} finally {
			setBusy(false);
		}
	};
	const updateSharing = (work: () => Promise<unknown>) =>
		void run(async () => {
			await work();
			await status.refetch();
		});
	const locate = () =>
		void run(async () => {
			const permission = await Location.requestForegroundPermissionsAsync();
			if (!permission.granted)
				throw new Error(
					"Allow location access in device settings to show your position.",
				);
			const { coords, timestamp } = await Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.Balanced,
			});
			setLocalPosition({
				latitude: coords.latitude,
				longitude: coords.longitude,
				sampledAt: new Date(timestamp).toISOString(),
			});
		});
	const openMaps = (point: Coordinates) => {
		const coordinates = `${point.latitude},${point.longitude}`;
		const url =
			Platform.OS === "ios"
				? `https://maps.apple.com/?ll=${coordinates}&q=Shared+location`
				: `https://www.google.com/maps/search/?api=1&query=${coordinates}`;
		void Linking.openURL(url).catch(() => setError("Couldn’t open Maps."));
	};

	return (
		<Sheet
			visible
			onClose={onClose}
			title={viewing ? "Location map" : "Share live location"}
		>
			<ScrollView
				style={{ maxHeight: height * 0.75 }}
				contentContainerClassName="gap-3 p-2"
			>
				{!viewing && !canShare ? (
					<Text>Live sharing requires an installed Wave build.</Text>
				) : status.isError ? (
					<>
						<Text tone="danger" accessibilityRole="alert">
							{status.error.message.includes("No procedure found")
								? "This Wave server needs an update to support live location."
								: `Couldn’t load shared locations. ${status.error.message}`}
						</Text>
						<Button
							label="Retry"
							pending={status.isFetching}
							onPress={() => void status.refetch()}
						/>
					</>
				) : status.isPending ? (
					<Text>Checking shared locations…</Text>
				) : viewing ? (
					<>
						{distance !== null && (
							<View className="rounded-xl bg-accent-soft px-4 py-3">
								<Text variant="title" tone="accent">
									{distance > 0 && distance < 0.1
										? "Less than 0.1 mi apart"
										: `${distanceFormat.format(distance)} mi apart`}
								</Text>
								<Text variant="caption" tone="muted">
									Straight-line distance
								</Text>
							</View>
						)}
						{points.length > 0 && <LiveLocationMap points={points} />}
						<View className="overflow-hidden rounded-xl bg-raised">
							{(["own", "peer"] as const).map((person) => {
								const point = person === "own" ? myPoint : peer;
								const label = person === "own" ? "You" : name;
								return (
									<View
										key={person}
										className={`min-h-14 flex-row items-center gap-3 px-3 py-1.5 ${person === "peer" ? "border-border border-t-hairline" : ""}`}
									>
										<View
											className="h-2.5 w-2.5 rounded-full"
											style={{ backgroundColor: locationColors[person] }}
										/>
										<View className="min-w-0 flex-1">
											<Text variant="label" numberOfLines={1}>
												{label}
											</Text>
											<Text variant="caption" tone="muted">
												{point
													? `${person === "own" && !own?.sampledAt ? "Only visible to you · " : ""}Updated ${new Date(point.sampledAt).toLocaleString()}`
													: person === "own"
														? "Your position isn’t on the map yet."
														: "Hasn’t shared a live location with you."}
											</Text>
										</View>
										{point && (
											<IconButton
												icon="open-outline"
												label={`Open ${label === "You" ? "your" : `${label}’s`} location in Maps`}
												size={18}
												onPress={() => openMaps(point)}
											/>
										)}
									</View>
								);
							})}
						</View>
						{!own?.sampledAt && (
							<Button
								label={
									localPosition ? "Refresh my position" : "Show my position"
								}
								pending={busy}
								pendingLabel="Finding your position…"
								variant="secondary"
								onPress={locate}
							/>
						)}
					</>
				) : own ? (
					<Text>
						You’re sharing with {name}{" "}
						{own.expiresAt
							? `until ${new Date(own.expiresAt).toLocaleString()}`
							: "until you stop"}
						.
					</Text>
				) : (
					<>
						<Text>
							Share your live location with {name}, including while Wave is in
							the background. You can stop at any time.
						</Text>
						<Button
							label="Share for one month"
							pending={busy}
							pendingLabel="Starting sharing…"
							onPress={() =>
								updateSharing(() => shareLiveLocation(userId, chatId, "month"))
							}
						/>
						<Button
							label="Share until I stop"
							disabled={busy}
							variant="secondary"
							onPress={() =>
								updateSharing(() =>
									shareLiveLocation(userId, chatId, "forever"),
								)
							}
						/>
					</>
				)}
				{!viewing && canShare && (own || status.isError) && (
					<Button
						label="Stop sharing my location"
						pending={busy}
						pendingLabel="Stopping sharing…"
						variant="danger"
						onPress={() =>
							updateSharing(() => stopSharingLocation(userId, chatId))
						}
					/>
				)}
				{!!error && (
					<Text tone="danger" accessibilityRole="alert">
						{error}
					</Text>
				)}
			</ScrollView>
		</Sheet>
	);
}
