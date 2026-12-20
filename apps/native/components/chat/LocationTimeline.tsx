import Ionicons from "@expo/vector-icons/Ionicons";
import { timelineDay } from "@wave/db/schemas/location-timeline";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { formatAddress } from "@/lib/location-format";
import { useTheme } from "@/lib/theme";
import {
	gapMs,
	namedPlace,
	routeKey,
	routeLegs,
	routePoints,
	type TrackPoint,
} from "@/lib/today-route";
import { trpc } from "@/lib/trpc-client";
import {
	LiveLocationMap,
	locationColors,
	type MapPinPoint,
	type MapPlace,
} from "./LiveLocationMap";

type Person = "own" | "peer";

const mapPins: MapPinPoint[] = [];

function splitTrack(points: TrackPoint[]) {
	const segments: { key: string; points: TrackPoint[] }[] = [];
	let previous: TrackPoint | undefined;
	for (const point of points) {
		const latest = segments.at(-1);
		if (
			!latest ||
			!previous ||
			Date.parse(point.sampledAt) - Date.parse(previous.sampledAt) > gapMs
		)
			segments.push({ key: point.sampledAt, points: [point] });
		else latest.points.push(point);
		previous = point;
	}
	return segments;
}

function RoutePlayback({
	points: samples,
	places,
	timeZone,
	person,
}: {
	points: TrackPoint[];
	places: MapPlace[];
	timeZone: string;
	person: Person;
}) {
	const { colors } = useTheme();
	const points = useMemo(() => routePoints(samples), [samples]);
	const legs = useMemo(() => routeLegs(points, places), [points, places]);
	const [limit, setLimit] = useState(5);
	const [labels, setLabels] = useState<Record<string, string>>({});
	const resolved = useRef(new Set<string>());
	const reduceMotion = useReducedMotion();
	const route = useMemo(
		() => ({
			points,
			segments: splitTrack(points),
			color: locationColors[person],
		}),
		[points, person],
	);
	const format = useMemo(
		() => new Intl.DateTimeFormat(undefined, { timeZone, timeStyle: "short" }),
		[timeZone],
	);
	const [index, setIndex] = useState<number | null>(null);
	const [playing, setPlaying] = useState(false);
	const trackWidth = useRef(1);
	const lastIndex = points.length - 1;
	const selected = Math.min(index ?? lastIndex, lastIndex);
	const point = points[selected];
	const first = points[0];
	const last = points[lastIndex];
	const time = (sample: TrackPoint) =>
		format.format(new Date(sample.sampledAt));

	useEffect(() => {
		if (!playing) return;
		const timeout = setTimeout(
			() => {
				const next = Math.min(selected + 1, lastIndex);
				setIndex(next);
				if (next === lastIndex) setPlaying(false);
			},
			Math.max(100, Math.min(340, 15_000 / lastIndex)),
		);
		return () => clearTimeout(timeout);
	}, [playing, selected, lastIndex]);

	const seek = (next: number) => {
		setPlaying(false);
		setIndex(Math.min(lastIndex, Math.max(0, next)));
	};
	const visibleLegs = legs.slice(-limit).reverse();
	// Resolve only visible endpoints and the paused cursor. No per-frame
	// geocoding or persistent location cache, and no permission prompt.
	const keys = [
		...new Set(
			[
				...(playing ? [] : [selected]),
				...visibleLegs.flatMap((l) => [l.to, l.from]),
			]
				.map((i) => points[i])
				.filter((p): p is TrackPoint => !!p && !namedPlace(p, places))
				.map(routeKey),
		),
	].join("|");
	useEffect(() => {
		let cancelled = false;
		const resolve = async () => {
			for (const key of keys.split("|")) {
				if (cancelled || !key || resolved.current.has(key)) continue;
				const [latitude, longitude] = key.split(", ").map(Number);
				if (latitude === undefined || longitude === undefined) continue;
				try {
					const [address] = await Location.reverseGeocodeAsync({
						latitude,
						longitude,
					});
					const name = formatAddress(address);
					if (cancelled) return;
					if (name) setLabels((current) => ({ ...current, [key]: name }));
				} catch {
					// Keep a useful coordinate label offline.
				}
				resolved.current.add(key);
				await new Promise((resolve) => setTimeout(resolve, 350));
			}
		};
		const debounce = setTimeout(() => void resolve(), 300);
		return () => {
			cancelled = true;
			clearTimeout(debounce);
		};
	}, [keys]);
	const label = (p: TrackPoint) => {
		const place = namedPlace(p, places);
		return place
			? `${place.emoji} ${place.name}`
			: labels[routeKey(p)] || routeKey(p);
	};
	if (!point || !first || !last) return null;

	const startTime = Date.parse(first.sampledAt);
	const span = Date.parse(last.sampledAt) - startTime;
	const progress =
		span > 0 ? (Date.parse(point.sampledAt) - startTime) / span : 0;
	const previous = points[selected - 1];
	const slide =
		playing &&
		!reduceMotion &&
		!!previous &&
		Date.parse(point.sampledAt) - Date.parse(previous.sampledAt) <= gapMs;
	return (
		<View className="gap-3">
			<LiveLocationMap
				points={mapPins}
				route={route}
				cursor={point}
				cursorLabel={label(point)}
				slideCursor={slide}
				height={232}
			/>
			<View className="gap-2 rounded-2xl border border-border bg-raised px-3 pt-3 pb-2">
				<View className="flex-row items-center justify-between gap-2">
					<View className="shrink">
						<Text variant="heading">{time(point)}</Text>
						<Text variant="caption" tone="muted">
							{label(point)}
						</Text>
					</View>
					{lastIndex > 0 && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								playing ? "Pause route replay" : "Replay route"
							}
							onPress={() => {
								haptics.tap();
								if (playing) setPlaying(false);
								else {
									if (selected === lastIndex) setIndex(0);
									setPlaying(true);
								}
							}}
							className="min-h-11 flex-row items-center gap-2 rounded-full bg-surface px-4 active:opacity-70"
						>
							<Ionicons
								name={playing ? "pause" : "play"}
								size={15}
								color={colors.accentInk}
							/>
							<Text variant="label" tone="accent">
								{playing ? "Pause" : "Replay"}
							</Text>
						</Pressable>
					)}
				</View>
				{lastIndex > 0 && (
					<View>
						<Pressable
							accessibilityRole="adjustable"
							accessibilityLabel="Timeline position"
							accessibilityValue={{
								min: 1,
								max: points.length,
								now: selected + 1,
								text: time(point),
							}}
							accessibilityActions={[
								{ name: "increment" },
								{ name: "decrement" },
							]}
							onAccessibilityAction={({ nativeEvent }) =>
								seek(
									selected + (nativeEvent.actionName === "increment" ? 1 : -1),
								)
							}
							onLayout={({ nativeEvent }) => {
								trackWidth.current = nativeEvent.layout.width;
							}}
							onPress={({ nativeEvent }) => {
								const target =
									startTime +
									(nativeEvent.locationX / trackWidth.current) * span;
								const next = points.findIndex(
									(sample) => Date.parse(sample.sampledAt) >= target,
								);
								const before = points[next - 1];
								const after = points[next];
								seek(
									!after
										? lastIndex
										: before &&
												target - Date.parse(before.sampledAt) <
													Date.parse(after.sampledAt) - target
											? next - 1
											: next,
								);
							}}
							className="h-10 justify-center px-1"
						>
							<View pointerEvents="none" className="h-1 rounded-full bg-border">
								<View
									className="h-full rounded-full bg-accent"
									style={{ width: `${progress * 100}%` }}
								/>
								<View
									className="absolute top-1/2 h-3 w-3 rounded-full bg-accent"
									style={{
										left: `${progress * 100}%`,
										marginTop: -6,
										marginLeft: -6,
									}}
								/>
							</View>
						</Pressable>
						<View className="flex-row justify-between gap-2">
							<Text variant="meta" tone="muted">
								{time(first)}
							</Text>
							<Text variant="meta" tone="muted">
								{time(last)}
							</Text>
						</View>
					</View>
				)}
			</View>
			{!legs.length ? (
				<Text variant="caption" tone="muted">
					Starting location · New stops appear after 100 m of movement.
				</Text>
			) : (
				<View className="gap-2">
					<Text variant="label">Today’s trips</Text>
					{visibleLegs.map((leg) => {
						const a = points[leg.from];
						const b = points[leg.to];
						if (!a || !b) return null;
						const distance =
							leg.meters < 1000
								? `${Math.round(leg.meters)} m`
								: `${(leg.meters / 1000).toFixed(1)} km`;
						return (
							<View
								key={b.sampledAt}
								className="rounded-2xl border border-border px-3 py-2"
								style={{
									backgroundColor:
										selected > leg.from && selected <= leg.to
											? colors.accentSoft
											: colors.raised,
								}}
							>
								{[a, b].map((stop, i) => (
									<Pressable
										key={stop.sampledAt}
										accessibilityRole="button"
										accessibilityLabel={`Show ${label(stop)} at ${time(stop)} on map`}
										onPress={() => seek(i === 0 ? leg.from : leg.to)}
										className="min-h-11 flex-row items-center gap-2"
									>
										<Ionicons
											name={i === 0 ? "ellipse-outline" : "location"}
											size={16}
											color={colors.accentInk}
										/>
										<Text variant="label" className="flex-1" numberOfLines={2}>
											{label(stop)}
										</Text>
										<Text variant="caption" tone="muted">
											{time(stop)}
										</Text>
									</Pressable>
								))}
								<Text variant="caption" tone="muted" className="pb-1 pl-6">
									{leg.gap
										? "Location changed · Path unknown"
										: `≈ ${distance} between samples`}
								</Text>
							</View>
						);
					})}
					{legs.length > limit && (
						<Button
							label="Show earlier trips"
							variant="secondary"
							compact
							onPress={() => setLimit(limit + 5)}
						/>
					)}
				</View>
			)}
		</View>
	);
}

export function LocationTimeline({
	places,
	chatId,
	peerName,
	ownLive,
	peerLive,
	canShare,
	now,
}: {
	chatId: string;
	places: MapPlace[];
	peerName: string;
	ownLive: boolean;
	peerLive: boolean;
	canShare: boolean;
	now: number;
}) {
	const [person, setPerson] = useState<Person>("peer");
	const utils = trpc.useUtils();
	const query = trpc.location.today.useQuery(
		{ chatId },
		{
			gcTime: 0,
			refetchInterval: 15_000,
			refetchOnMount: "always",
			refetchOnWindowFocus: "always",
			retry: false,
			meta: { showErrorToast: false },
		},
	);
	const setTimeline = trpc.location.setTimeline.useMutation({
		meta: { showErrorToast: false },
		onSuccess: async (_changed, { timeZone }) => {
			if (timeZone === null) {
				await utils.location.today.cancel({ chatId });
				utils.location.today.setData({ chatId }, (current) =>
					current ? { ...current, own: null } : current,
				);
			}
			await Promise.all([
				utils.location.today.invalidate({ chatId }),
				utils.location.status.invalidate({ chatId }),
			]);
		},
	});
	const shared = query.data?.[person];
	const visible =
		shared &&
		(person === "own" ? ownLive : peerLive) &&
		!query.isError &&
		timelineDay(shared.timeZone, new Date(now)) === shared.day
			? shared
			: null;
	const ownEnabled = !!query.data?.own;
	const peer = peerName.trim() || "Your chat partner";
	const empty = visible
		? "Today’s route will appear as new GPS updates arrive."
		: person === "peer"
			? `${peer} hasn’t shared a route today.`
			: "Your route is private until you turn on route sharing.";
	return (
		<View className="gap-3">
			<View className="flex-row gap-1 rounded-xl bg-raised p-1">
				{(["peer", "own"] as const).map((option) => (
					<Pressable
						key={option}
						accessibilityRole="tab"
						accessibilityState={{ selected: person === option }}
						onPress={() => setPerson(option)}
						className={`min-h-11 flex-1 items-center justify-center rounded-lg px-2 ${person === option ? "bg-surface" : ""}`}
					>
						<Text
							variant="label"
							numberOfLines={1}
							tone={person === option ? "accent" : "muted"}
						>
							{option === "own" ? "You" : peer}
						</Text>
					</Pressable>
				))}
			</View>
			{query.isError ? (
				<View className="items-start gap-2 rounded-2xl bg-raised p-4">
					<Text tone="danger">Couldn’t load today’s route.</Text>
					<Button
						label="Retry"
						compact
						variant="secondary"
						pending={query.isFetching}
						onPress={() => void query.refetch()}
					/>
				</View>
			) : query.isPending ? (
				<Text tone="muted" className="p-4">
					Loading today’s route…
				</Text>
			) : visible?.points.length ? (
				<RoutePlayback
					key={`${chatId}-${person}-${visible.day}`}
					points={visible.points}
					places={places}
					timeZone={visible.timeZone}
					person={person}
				/>
			) : (
				<View className="min-h-24 justify-center rounded-2xl bg-raised px-4 py-5">
					<Text tone="muted">{empty}</Text>
				</View>
			)}
			{canShare && !query.isPending && !query.isError && (
				<View className="items-start gap-2 rounded-2xl border border-border p-4">
					<Text variant="heading">Your route</Text>
					<Text variant="caption" tone="muted">
						{ownLive
							? ownEnabled
								? `${peer} can see today’s route. Wave starts a new route at midnight in your time zone until you turn route sharing off.`
								: `Let ${peer} see where you go while sharing live. Recording starts when you turn it on and resets at midnight.`
							: "Start sharing live from the Sharing tab to share your route."}
					</Text>
					{ownLive && (
						<Button
							label={ownEnabled ? "Stop sharing my route" : "Share my route"}
							variant={ownEnabled ? "secondary" : "primary"}
							compact
							pending={setTimeline.isPending}
							onPress={() => {
								if (!ownEnabled) setPerson("own");
								setTimeline.mutate({
									chatId,
									timeZone: ownEnabled
										? null
										: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
								});
							}}
						/>
					)}
					{setTimeline.isError && (
						<Text variant="caption" tone="danger" accessibilityRole="alert">
							Couldn’t change route sharing. Please try again.
						</Text>
					)}
				</View>
			)}
		</View>
	);
}
