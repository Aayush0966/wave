import Ionicons from "@expo/vector-icons/Ionicons";
import { isRunningInExpoGo } from "expo";
import { useState } from "react";
import {
	Linking,
	Platform,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { PressableScale } from "@/components/ui/PressableScale";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { shareLiveLocation, stopSharingLocation } from "@/lib/live-location";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";
import { LiveLocationMap } from "./LiveLocationMap";

export default function LiveLocationSheet({
	chatId,
	userId,
	name,
	onClose,
}: {
	chatId: string;
	userId: string;
	name: string;
	onClose: () => void;
}) {
	const nativeBuild = !isRunningInExpoGo();
	const status = trpc.location.status.useQuery(
		{ chatId },
		{
			enabled: nativeBuild,
			meta: { showErrorToast: false },
			refetchInterval: 10000,
			retry: false,
			gcTime: 0,
			staleTime: 0,
			refetchOnMount: "always",
		},
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [selected, setSelected] = useState<"own" | "peer">("peer");
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		setError("");
		try {
			await work();
			await status.refetch();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Please try again.");
		} finally {
			setBusy(false);
		}
	};
	const apiUnavailable =
		status.error?.data?.code === "NOT_FOUND" &&
		status.error.message.includes("No procedure found");
	const now = useNow(1000);
	const isActive = (share: { expiresAt: string | null }) =>
		!share.expiresAt || Date.parse(share.expiresAt) > now;
	const own = status.data?.own;
	const peer = status.data?.peer;
	const activeOwn = own && isActive(own) ? own : null;
	const activePeer = peer && isActive(peer) ? peer : null;
	// Older servers still return the share expiry but omit the sender's sample.
	const ownLocation = activeOwn?.sampledAt ? activeOwn : null;
	const showingOwn = !!ownLocation && (selected === "own" || !activePeer);
	const point = showingOwn ? ownLocation : activePeer;
	return (
		<Sheet visible onClose={onClose} title="Live location">
			<ScrollView
				style={{ maxHeight: height * 0.72 }}
				contentContainerClassName="gap-3 p-2"
			>
				{!nativeBuild ? (
					<Text>Live location requires an installed Wave build.</Text>
				) : apiUnavailable ? (
					<Text tone="danger" accessibilityRole="alert">
						This Wave server needs an update before you can share live location.
					</Text>
				) : status.isPending ? (
					<Text>Checking sharing status…</Text>
				) : status.isError ? (
					<>
						<Text tone="danger" accessibilityRole="alert">
							Couldn’t check live location. {status.error.message}
						</Text>
						<Button
							label="Retry sharing status"
							onPress={() => void status.refetch()}
						/>
					</>
				) : (
					<>
						{ownLocation && activePeer && (
							<View
								className="flex-row gap-1 rounded-xl bg-raised p-1"
								accessibilityRole="tablist"
							>
								{(["own", "peer"] as const).map((person) => {
									const active = person === selected;
									return (
										<PressableScale
											key={person}
											style={{ flex: 1 }}
											accessibilityRole="tab"
											accessibilityState={{ selected: active }}
											onPress={() => setSelected(person)}
										>
											<View
												className={`flex-row items-center justify-center gap-1.5 rounded-lg px-2 py-2 ${active ? "bg-surface" : ""}`}
											>
												<Ionicons
													name={
														person === "own"
															? "navigate-outline"
															: "person-outline"
													}
													size={16}
													color={active ? colors.foreground : colors.muted}
												/>
												<Text
													variant="label"
													tone={active ? "default" : "muted"}
													numberOfLines={1}
													className="shrink"
												>
													{person === "own" ? "You" : name}
												</Text>
											</View>
										</PressableScale>
									);
								})}
							</View>
						)}
						{point ? (
							<>
								<View className="flex-row items-center gap-2">
									<Ionicons
										name="location-outline"
										size={18}
										color={colors.accent}
									/>
									<Text variant="heading" className="shrink">
										{showingOwn
											? "Your shared location"
											: `${name}’s shared location`}
									</Text>
								</View>
								<LiveLocationMap
									key={showingOwn ? "own" : "peer"}
									latitude={point.latitude}
									longitude={point.longitude}
								/>
								<View>
									<Text variant="caption" tone="muted">
										Updated {new Date(point.sampledAt).toLocaleString()}
									</Text>
									<Text variant="meta" tone="muted">
										{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
									</Text>
								</View>
								<PressableScale
									accessibilityRole="button"
									onPress={() => {
										const coordinates = `${point.latitude},${point.longitude}`;
										void Linking.openURL(
											Platform.OS === "ios"
												? `https://maps.apple.com/?ll=${coordinates}&q=Shared+location`
												: `https://www.google.com/maps/search/?api=1&query=${coordinates}`,
										).catch(() => setError("Could not open Maps."));
									}}
								>
									<View className="flex-row items-center justify-center gap-2 rounded-xl bg-raised px-4 py-3">
										<Ionicons
											name="map-outline"
											size={18}
											color={colors.foreground}
										/>
										<Text variant="label">Open in Maps</Text>
										<Ionicons
											name="open-outline"
											size={16}
											color={colors.muted}
										/>
									</View>
								</PressableScale>
							</>
						) : (
							<Text variant="caption">
								{name} hasn’t shared a location with you.
							</Text>
						)}
						{activeOwn ? (
							<Text variant="caption" tone="muted">
								You’re sharing with {name}{" "}
								{activeOwn.expiresAt
									? `until ${new Date(activeOwn.expiresAt).toLocaleString()}`
									: "until you stop"}
								.
							</Text>
						) : (
							<>
								<Text>
									Share your location with {name}, including while Wave is in
									the background. You can stop here at any time.
								</Text>
								<Button
									disabled={busy}
									label="Share for one month"
									onPress={() =>
										void run(() => shareLiveLocation(userId, chatId, "month"))
									}
								/>
								<Button
									disabled={busy}
									label="Share until I stop"
									variant="secondary"
									onPress={() =>
										void run(() => shareLiveLocation(userId, chatId, "forever"))
									}
								/>
							</>
						)}
					</>
				)}
				{nativeBuild && !apiUnavailable && (activeOwn || status.isError) && (
					<Button
						disabled={busy}
						label="Stop sharing my location"
						variant="danger"
						onPress={() => void run(() => stopSharingLocation(userId, chatId))}
					/>
				)}
				{busy && <Text variant="caption">Updating location sharing…</Text>}
				{!!error && (
					<Text tone="danger" accessibilityRole="alert">
						{error}
					</Text>
				)}
			</ScrollView>
		</Sheet>
	);
}
