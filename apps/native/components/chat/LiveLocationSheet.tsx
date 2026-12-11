import Ionicons from "@expo/vector-icons/Ionicons";
import { isRunningInExpoGo } from "expo";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	Linking,
	Platform,
	Pressable,
	ScrollView,
	useWindowDimensions,
	View,
} from "react-native";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { haptics } from "@/lib/haptics";
import {
	ensureBackgroundLocation,
	ensureForegroundLocation,
	getAccurateCurrentPosition,
	hasPreciseLocationPermission,
	type LocationSample,
	publishLiveLocationFix,
	resumeLiveLocation,
	shareLiveLocation,
	stopSharingLocation,
} from "@/lib/live-location";
import {
	etaLabel,
	isPreciseFix,
	midpoint,
	motionLabel,
	STALE_AFTER_MS,
} from "@/lib/location-format";
import {
	type Coordinates,
	distanceMiles,
	formatDistance,
	formatRelativeTime,
} from "@/lib/location-map";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import {
	LiveLocationMap,
	locationColors,
	type MapPinPoint,
} from "./LiveLocationMap";
import { accuracyLabel, directionsTo, openInMaps } from "./LocationBubble";
import { LocationTimeline } from "./LocationTimeline";
import PlacesPanel from "./PlacesPanel";

type LocationMode = "share" | "map" | "today";

type PersonInfo = {
	name: string;
	image?: string | null;
};

function formatAddress(place: Location.LocationGeocodedAddress | undefined) {
	if (!place) return "";
	const parts = [
		place.street || place.district || place.name,
		place.city || place.subregion || place.region,
	]
		.map((part) => part?.trim())
		.filter((part): part is string => !!part);
	return [...new Set(parts)].join(", ");
}

export default function LiveLocationSheet({
	chatId,
	userId,
	ownUser,
	peerUser,
	onClose,
}: {
	chatId: string;
	userId: string;
	ownUser: PersonInfo;
	peerUser: PersonInfo;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const canShare = !isRunningInExpoGo();
	const [activeMode, setActiveMode] = useState<LocationMode>("map");
	const viewing = activeMode !== "share";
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
	const [locating, setLocating] = useState(false);
	const [fixToShare, setFixToShare] = useState<LocationSample | null>(null);
	const [sync, setSync] = useState<
		"sending" | "shared" | "needs-device" | "failed" | null
	>(null);
	const [error, setError] = useState("");
	const [precisePermission, setPrecisePermission] = useState<boolean | null>(
		null,
	);
	const [offerBackground, setOfferBackground] = useState(false);
	const [requestingBackground, setRequestingBackground] = useState(false);
	const [localPosition, setLocalPosition] = useState<LocationSample | null>(
		null,
	);
	const [places, setPlaces] = useState<Record<string, string>>({});
	const savedPlaces = trpc.location.places.useQuery(
		{ chatId },
		{ staleTime: 60_000, meta: { showErrorToast: false }, retry: false },
	);
	const placeList = savedPlaces.data ?? [];
	const placeName = (id: string | null | undefined) => {
		const place = id ? placeList.find((item) => item.id === id) : undefined;
		return place ? `${place.emoji} At ${place.name}` : null;
	};
	const sendPin = trpc.location.send.useMutation({
		onSuccess: () => {
			haptics.send();
			toast.success("Location sent");
			onClose();
		},
		onError: (cause) => setError(cause.message),
	});
	const refreshing = useRef(false);
	const previousGap = useRef<number | null>(null);
	const [trend, setTrend] = useState<"closer" | "apart" | null>(null);
	const geocodeCache = useRef(new Map<string, string>());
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
	const sharingHere = !!own;
	const ownStale = !!own && now - Date.parse(own.sampledAt) > STALE_AFTER_MS;
	const localOnly =
		!own || ownStale || sync === "needs-device" || sync === "failed";
	const myPoint: LocationSample | null =
		own?.sampledAt &&
		(!localPosition ||
			Date.parse(own.sampledAt) >= Date.parse(localPosition.sampledAt))
			? own
			: (localPosition ?? (own?.sampledAt ? own : null));

	const points: MapPinPoint[] = [
		...(myPoint
			? [
					{
						...myPoint,
						person: "own" as const,
						name: ownUser.name || "You",
						image: ownUser.image,
					},
				]
			: []),
		...(peer
			? [
					{
						...peer,
						person: "peer" as const,
						name: peerUser.name || "Friend",
						image: peerUser.image,
					},
				]
			: []),
	];
	const peerStale =
		!!peer?.sampledAt && now - Date.parse(peer.sampledAt) > STALE_AFTER_MS;
	const preciseComparison = !!(
		myPoint &&
		peer &&
		!peerStale &&
		now - Date.parse(myPoint.sampledAt) <= STALE_AFTER_MS &&
		isPreciseFix(myPoint.accuracy) &&
		isPreciseFix(peer.accuracy)
	);
	const distance = myPoint && peer ? distanceMiles(myPoint, peer) : null;
	const meters = distance !== null ? distance * 1609.344 : null;
	// Only a change bigger than both fixes' blur counts as getting closer or further.
	useEffect(() => {
		if (meters === null || !preciseComparison) {
			previousGap.current = null;
			setTrend(null);
			return;
		}
		const noise = Math.max(
			40,
			(myPoint?.accuracy ?? 30) + (peer?.accuracy ?? 30),
		);
		const before = previousGap.current;
		if (before === null) previousGap.current = meters;
		else if (Math.abs(before - meters) > noise) {
			setTrend(meters < before ? "closer" : "apart");
			previousGap.current = meters;
		}
	}, [meters, myPoint?.accuracy, peer?.accuracy, preciseComparison]);
	const peerMotion =
		peerStale || !isPreciseFix(peer?.accuracy)
			? null
			: motionLabel(peer?.speed);
	const formattedDistance = distance !== null ? formatDistance(distance) : null;

	const refreshMyFix = useCallback(
		async (manual: boolean) => {
			if (refreshing.current) return;
			refreshing.current = true;
			setLocating(true);
			setError("");
			try {
				const permission = await ensureForegroundLocation(!manual);
				if (!permission.granted) {
					setPrecisePermission(null);
					setOfferBackground(false);
					setError("Wave needs location access to show your GPS pin.");
					return;
				}
				const precise = hasPreciseLocationPermission(permission);
				setPrecisePermission(precise);
				if (canShare) {
					void Location.getBackgroundPermissionsAsync()
						.then(({ granted, canAskAgain }) =>
							setOfferBackground(!granted && canAskAgain),
						)
						.catch(() => {});
				}
				const fix = await getAccurateCurrentPosition({
					fresh: manual,
					approximate: !precise,
					target: precise ? (manual ? 15 : 30) : 3_000,
					timeoutMs: manual && precise ? 12_000 : 5_000,
					onProgress: setLocalPosition,
				});
				setLocalPosition(fix);
				setFixToShare(fix);
			} catch (cause) {
				setError(
					cause instanceof Error ? cause.message : "Couldn’t find GPS fix.",
				);
			} finally {
				refreshing.current = false;
				setLocating(false);
			}
		},
		[canShare],
	);

	const allowBackground = async () => {
		setRequestingBackground(true);
		try {
			const { granted, canAskAgain } = await ensureBackgroundLocation();
			setOfferBackground(!granted && canAskAgain);
		} catch {
			toast.error("Couldn’t request background location.");
		} finally {
			setRequestingBackground(false);
		}
	};

	// Automatically fetch a fresh GPS position when opening the map.
	useEffect(() => {
		if (!viewing) return;
		void refreshMyFix(false);
	}, [viewing, refreshMyFix]);

	// The GPS and the server's share status can arrive in either order.
	const { refetch } = status;
	useEffect(() => {
		if (!canShare || !sharingHere || !fixToShare) return;
		let cancelled = false;
		setSync("sending");
		void publishLiveLocationFix(userId, chatId, fixToShare)
			.then((shared) => {
				if (cancelled) return;
				setSync(shared ? "shared" : "needs-device");
				if (shared) void refetch();
			})
			.catch(() => {
				if (!cancelled) setSync("failed");
			});
		return () => {
			cancelled = true;
		};
	}, [canShare, chatId, fixToShare, refetch, sharingHere, userId]);

	// Reverse-geocode coordinates on device so users see real street/area names.
	const ownLat = isPreciseFix(myPoint?.accuracy)
		? myPoint?.latitude
		: undefined;
	const ownLng = isPreciseFix(myPoint?.accuracy)
		? myPoint?.longitude
		: undefined;
	const peerLat =
		!peerStale && isPreciseFix(peer?.accuracy) ? peer?.latitude : undefined;
	const peerLng =
		!peerStale && isPreciseFix(peer?.accuracy) ? peer?.longitude : undefined;
	useEffect(() => {
		let cancelled = false;
		const resolvePlace = async (
			key: string,
			lat: number | undefined,
			lng: number | undefined,
		) => {
			if (lat === undefined || lng === undefined) return;
			const coordKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
			const cached = geocodeCache.current.get(coordKey);
			if (cached !== undefined) {
				if (!cancelled && cached)
					setPlaces((prev) =>
						prev[key] === cached ? prev : { ...prev, [key]: cached },
					);
				return;
			}
			try {
				const results = await Location.reverseGeocodeAsync({
					latitude: lat,
					longitude: lng,
				});
				const label = formatAddress(results[0]);
				geocodeCache.current.set(coordKey, label);
				if (!cancelled && label)
					setPlaces((prev) => ({ ...prev, [key]: label }));
			} catch {
				// Geocoding can fail offline; coordinates & Maps link remain available.
			}
		};
		void resolvePlace("own", ownLat, ownLng);
		void resolvePlace("peer", peerLat, peerLng);
		return () => {
			cancelled = true;
		};
	}, [ownLat, ownLng, peerLat, peerLng]);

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
	const resumeSharing = () =>
		updateSharing(async () => {
			setFixToShare(null);
			setSync("sending");
			try {
				const fix = await resumeLiveLocation(userId, chatId);
				setLocalPosition(fix);
				setSync("shared");
			} catch (error) {
				setSync("needs-device");
				throw error;
			}
		});
	const openMaps = (point: Coordinates, label: string) => {
		const coordinates = `${point.latitude},${point.longitude}`;
		const encoded = encodeURIComponent(label);
		const url =
			Platform.OS === "ios"
				? `https://maps.apple.com/?ll=${coordinates}&q=${encoded}`
				: `https://www.google.com/maps/search/?api=1&query=${coordinates}`;
		void Linking.openURL(url).catch(() => setError("Couldn’t open Maps."));
	};

	return (
		<Sheet
			visible
			onClose={onClose}
			title={
				activeMode === "today"
					? "Today’s route"
					: viewing
						? "Live locations"
						: "Share live location"
			}
		>
			<ScrollView
				style={{ maxHeight: height * 0.78 }}
				contentContainerClassName="gap-3 p-2"
				showsVerticalScrollIndicator={false}
			>
				<View className="flex-row gap-2 rounded-xl bg-raised p-1">
					{(
						[
							{ key: "map", label: "Live" },
							{ key: "today", label: "Today" },
							{ key: "share", label: "Sharing" },
						] as const
					)
						.filter((tab) => canShare || tab.key !== "share")
						.map((tab) => {
							const selected = activeMode === tab.key;
							return (
								<Pressable
									key={tab.key}
									accessibilityRole="tab"
									accessibilityState={{ selected }}
									onPress={() => setActiveMode(tab.key)}
									className={`min-h-11 flex-1 items-center justify-center rounded-lg px-2 ${selected ? "bg-bubble-own" : ""}`}
								>
									<Text variant="label" tone={selected ? "onAccent" : "muted"}>
										{tab.label}
									</Text>
								</Pressable>
							);
						})}
				</View>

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
				) : activeMode === "today" ? (
					<LocationTimeline
						chatId={chatId}
						peerName={peerUser.name}
						ownLive={!!own}
						peerLive={!!peer}
						canShare={canShare}
						now={now}
					/>
				) : viewing ? (
					<>
						{formattedDistance && (
							<View className="flex-row items-center justify-between rounded-xl bg-accent-soft px-4 py-3">
								<View>
									<Text variant="title" tone="accent">
										{formattedDistance.primary}
									</Text>
									<Text variant="caption" tone="muted">
										{formattedDistance.secondary}
										{!preciseComparison
											? " · Estimated from map pins"
											: meters !== null && meters > 150
												? ` · ${etaLabel(meters, peer?.speed)}`
												: " · Straight-line distance"}
									</Text>
									{trend && (
										<Text variant="meta" tone="accent">
											{trend === "closer" ? "Getting closer" : "Moving apart"}
										</Text>
									)}
								</View>
								<Ionicons name="navigate" size={20} color={colors.accent} />
							</View>
						)}

						{offerBackground && (
							<View className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-raised px-3.5 py-2.5">
								<Text variant="caption" tone="muted" className="flex-1">
									While using the app. Allow background access to keep an active
									live share updating when Wave is closed.
								</Text>
								<Button
									label="Allow all the time"
									compact
									variant="secondary"
									pending={requestingBackground}
									onPress={() => void allowBackground()}
								/>
							</View>
						)}
						{precisePermission === false && (
							<Text variant="caption" tone="muted">
								Your pin shows the approximate location allowed by Android.
							</Text>
						)}

						{precisePermission === true &&
							myPoint?.accuracy != null &&
							!isPreciseFix(myPoint.accuracy) && (
								<Text variant="caption" tone="muted">
									Your GPS estimate is {accuracyLabel(myPoint.accuracy)}. Try
									Refresh GPS near a window or outdoors.
								</Text>
							)}

						{points.length > 0 ? (
							<LiveLocationMap points={points} places={placeList} />
						) : (
							<View className="items-center gap-2 rounded-2xl border border-border bg-raised px-5 py-8">
								<Ionicons
									name="location-outline"
									size={28}
									color={colors.muted}
								/>
								<Text variant="label">No locations on the map yet</Text>
								<Text variant="caption" tone="muted" className="text-center">
									Show your GPS position or share your live location with{" "}
									{peerUser.name}.
								</Text>
							</View>
						)}

						<View className="overflow-hidden rounded-xl bg-raised">
							{(["own", "peer"] as const).map((person) => {
								const point = person === "own" ? myPoint : peer;
								const info = person === "own" ? ownUser : peerUser;
								const displayName = person === "own" ? "You" : peerUser.name;
								const place =
									(person === "own" ? ownLat : peerLat) !== undefined
										? places[person]
										: undefined;
								const precision = accuracyLabel(point?.accuracy);
								const accuracyText = precision ? ` · ${precision}` : "";
								const atPlace =
									(person === "own" ? ownLat : peerLat) !== undefined
										? placeName(person === "own" ? own?.placeId : peer?.placeId)
										: null;
								const motion = person === "peer" ? peerMotion : null;
								return (
									<View
										key={person}
										className={`min-h-16 flex-row items-center gap-3 px-3 py-2.5 ${person === "peer" ? "border-border border-t-hairline" : ""}`}
									>
										<View
											style={{
												borderRadius: 999,
												borderWidth: 2,
												borderColor: locationColors[person],
												padding: 1,
											}}
										>
											<Avatar
												name={info.name}
												image={info.image}
												size="sm"
												online={!!point}
											/>
										</View>
										<View className="min-w-0 flex-1">
											<View className="flex-row items-center gap-1.5">
												<Text variant="label" numberOfLines={1}>
													{displayName}
												</Text>
												{person === "own" && own && !localOnly && (
													<View className="rounded-full bg-accent-soft px-2 py-0.5">
														<Text
															variant="meta"
															tone="accent"
															style={{ fontSize: 10, lineHeight: 13 }}
														>
															Live
														</Text>
													</View>
												)}
											</View>
											{point ? (
												<>
													{!!(atPlace || place) && (
														<Text variant="caption" numberOfLines={1}>
															{atPlace ?? place}
														</Text>
													)}
													{motion && (
														<View className="flex-row items-center gap-1">
															<Ionicons
																name={motion.icon}
																size={12}
																color={colors.accentInk}
															/>
															<Text
																variant="meta"
																style={{ color: colors.accentInk }}
															>
																{motion.label}
															</Text>
														</View>
													)}
													{person === "own" && own && ownStale && (
														<Text variant="meta" tone="muted">
															Last shared{" "}
															{formatRelativeTime(own.sampledAt, now)}
														</Text>
													)}
													{person === "peer" && peerStale && (
														<Text
															variant="meta"
															tone="danger"
															numberOfLines={2}
														>
															Showing their last shared location.
														</Text>
													)}
													{person === "peer" &&
														point.accuracy != null &&
														!isPreciseFix(point.accuracy) && (
															<Text variant="meta" tone="muted">
																Approximate location. They can check Precise
																Location and refresh GPS on their phone.
															</Text>
														)}
													<Text variant="meta" tone="muted" numberOfLines={1}>
														{person === "own" &&
														point === localPosition &&
														localOnly
															? "Only on this phone · "
															: ""}
														{formatRelativeTime(point.sampledAt, now)}
														{accuracyText}
													</Text>
												</>
											) : (
												<Text variant="caption" tone="muted">
													{person === "own"
														? "Your position isn’t on the map yet."
														: "Hasn’t shared a live location with you."}
												</Text>
											)}
										</View>
										{point && person === "peer" && (
											<IconButton
												icon="navigate-outline"
												label={
													peerStale || !isPreciseFix(point.accuracy)
														? `Directions to ${displayName}’s last reported area`
														: `Directions to ${displayName}`
												}
												size={18}
												onPress={() =>
													directionsTo(point.latitude, point.longitude)
												}
											/>
										)}
										{point && (
											<IconButton
												icon="open-outline"
												label={`Open ${displayName === "You" ? "your" : `${displayName}’s`} location in Maps`}
												size={18}
												onPress={() => openMaps(point, displayName)}
											/>
										)}
									</View>
								);
							})}
						</View>

						{own && sync === "needs-device" && (
							<View className="gap-2 rounded-xl bg-raised p-3">
								<Text variant="caption" tone="muted">
									Your live share isn’t linked to this phone.
								</Text>
								<Button
									label="Resume sharing on this phone"
									pending={busy}
									onPress={resumeSharing}
								/>
							</View>
						)}
						{own && sync === "failed" && (
							<Text variant="caption" tone="danger" accessibilityRole="alert">
								Couldn’t sync your pin. Tap Refresh GPS to try again.
							</Text>
						)}
						{own && sync === "sending" && (
							<Text variant="caption" tone="muted">
								Syncing your live location…
							</Text>
						)}
						<View className="flex-row gap-2">
							<View className="flex-1">
								<Button
									label={myPoint ? "Refresh GPS" : "Show my position"}
									pending={locating || (sync === "sending" && !!own)}
									pendingLabel={locating ? "Locating…" : "Syncing…"}
									variant="secondary"
									onPress={() => void refreshMyFix(true)}
								/>
							</View>
							{canShare && !own && (
								<View className="flex-1">
									<Button
										label="Share live"
										disabled={busy}
										onPress={() => setActiveMode("share")}
									/>
								</View>
							)}
						</View>
						<View className="flex-row gap-2">
							<View className="flex-1">
								<Button
									label="Send my location"
									compact
									variant="secondary"
									disabled={!localPosition && !myPoint}
									pending={sendPin.isPending}
									onPress={() => {
										const fix = localPosition ?? myPoint;
										if (!fix) return;
										sendPin.mutate({
											chatId,
											clientMessageId: Crypto.randomUUID(),
											latitude: fix.latitude,
											longitude: fix.longitude,
											accuracy: fix.accuracy ?? null,
											label: places.own || undefined,
										});
									}}
								/>
							</View>
							{myPoint && peer && preciseComparison && (
								<View className="flex-1">
									<Button
										label="Meet halfway"
										compact
										variant="secondary"
										onPress={() => {
											const middle = midpoint(myPoint, peer);
											openInMaps(middle.latitude, middle.longitude, "Halfway");
										}}
									/>
								</View>
							)}
						</View>
						<PlacesPanel
							chatId={chatId}
							places={placeList}
							here={localPosition ?? myPoint}
							peerName={peerUser.name}
						/>
					</>
				) : own ? (
					<View className="gap-3">
						{points.length > 0 && (
							<LiveLocationMap points={points} places={placeList} />
						)}
						<View className="flex-row items-center gap-3 rounded-xl bg-accent-soft px-4 py-3">
							<Avatar
								name={peerUser.name}
								image={peerUser.image}
								size="sm"
								online={!!peer}
							/>
							<View className="flex-1">
								<Text variant="label" tone="accent">
									Sharing live with {peerUser.name}
								</Text>
								<Text variant="caption" tone="muted">
									{own.expiresAt
										? `Until ${new Date(own.expiresAt).toLocaleString()}`
										: "Active until you stop"}
								</Text>
							</View>
						</View>
					</View>
				) : (
					<>
						{points.length > 0 && (
							<LiveLocationMap points={points} places={placeList} />
						)}
						<Text>
							Share your live GPS location with {peerUser.name}, including while
							Wave is in the background. You can stop at any time.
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
