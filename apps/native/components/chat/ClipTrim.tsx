import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import type { VideoPlayer, VideoThumbnail } from "expo-video";
import { useEffect, useLayoutEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import {
	type ClipRange,
	trimAt,
	videoDurationLabel,
} from "@/lib/camera-capture";

export const mark = (ms: number) =>
	`${videoDurationLabel(ms) ?? "0:00"}.${Math.floor((ms % 1000) / 100)}`;

export function ClipTrim({
	duration,
	range,
	onChange,
	player,
}: {
	duration: number;
	range: ClipRange;
	onChange: (next: ClipRange, previewMs: number) => void;
	player: VideoPlayer;
}) {
	const [width, setWidth] = useState(0);
	const dragging = useSharedValue<ClipRange | null>(null);
	const [frames, setFrames] = useState<VideoThumbnail[]>([]);
	useEffect(() => {
		let active = true;
		const times = Array.from(
			{ length: 8 },
			(_, i) => (duration * (i + 0.5)) / 8000,
		);
		void player
			.generateThumbnailsAsync(times, { maxWidth: 128, maxHeight: 128 })
			.then((items) => {
				if (active) setFrames(items);
			})
			.catch(() => {
				/* Trimming also works without a filmstrip. */
			});
		return () => {
			active = false;
		};
	}, [duration, player]);
	const onPause = () => player.pause();
	const lastSeek = useSharedValue(0);
	const scrub = (ms: number) => {
		player.currentTime = ms / 1000;
	};
	useLayoutEffect(() => {
		if (
			dragging.value?.startMs === range.startMs &&
			dragging.value.endMs === range.endMs
		)
			dragging.value = null;
	}, [range, dragging]);
	const start = range.startMs;
	const end = range.endMs || duration;
	const active = useAnimatedStyle(() => ({
		left: (width * (dragging.value?.startMs ?? start)) / duration,
		right: width * (1 - (dragging.value?.endMs ?? end) / duration),
	}));
	const handle = (edge: "start" | "end") => {
		const left = edge === "start";
		const value = left ? start : end;
		const apply = (next: ClipRange) =>
			onChange(next, left ? next.startMs : next.endMs - 1);
		const pan = Gesture.Pan()
			.enabled(width > 0)
			.minDistance(1)
			.onStart(() => {
				lastSeek.value = 0;
				runOnJS(onPause)();
			})
			.onUpdate((e) => {
				dragging.value = trimAt(
					range,
					edge,
					value + (duration * e.translationX) / width,
					duration,
				);
				// Bound decoder work while the handles continue to track every frame.
				const now = Date.now();
				if (now - lastSeek.value >= 100) {
					lastSeek.value = now;
					runOnJS(scrub)(
						left ? dragging.value.startMs : dragging.value.endMs - 1,
					);
				}
			})
			.onFinalize((_, success) => {
				if (success && dragging.value) runOnJS(apply)(dragging.value);
				else dragging.value = null;
			});
		return (
			<GestureDetector gesture={pan}>
				<View
					accessible
					accessibilityRole="adjustable"
					accessibilityLabel={left ? "Clip start" : "Clip end"}
					accessibilityValue={{
						min: 0,
						max: duration,
						now: value,
						text: mark(value),
					}}
					accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
					onAccessibilityAction={(e) =>
						apply(
							trimAt(
								range,
								edge,
								value + (e.nativeEvent.actionName === "increment" ? 100 : -100),
								duration,
							),
						)
					}
					style={{
						position: "absolute",
						top: 0,
						[left ? "left" : "right"]: 0,
						width: 30,
						height: 44,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: "#A4EACA",
						borderRadius: 9,
					}}
				>
					<Ionicons
						name={left ? "chevron-forward" : "chevron-back"}
						color="#09271D"
						size={19}
					/>
				</View>
			</GestureDetector>
		);
	};
	return (
		<View style={{ gap: 6, paddingHorizontal: 4 }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Text variant="caption" style={{ color: "white" }}>
					{mark(start)} – {mark(end)} · {mark(end - start)}
				</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Reset trim"
					hitSlop={10}
					onPress={() => onChange({ startMs: 0, endMs: 0 }, 0)}
				>
					<Text variant="label" style={{ color: "#A4EACA" }}>
						Reset
					</Text>
				</Pressable>
			</View>
			<View
				style={{ height: 44, marginVertical: 3 }}
				onLayout={(e) => setWidth(Math.max(0, e.nativeEvent.layout.width - 60))}
			>
				<View
					pointerEvents="none"
					style={{
						position: "absolute",
						top: 3,
						bottom: 3,
						left: 30,
						right: 30,
						flexDirection: "row",
						backgroundColor: "#283241",
					}}
				>
					{frames.map((frame, i) => (
						<Image
							key={i}
							source={frame}
							style={{ flex: 1 }}
							contentFit="cover"
						/>
					))}
				</View>
				<Animated.View style={[{ position: "absolute", height: 44 }, active]}>
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							top: 1,
							bottom: 1,
							left: 26,
							right: 26,
							borderColor: "#A4EACA",
							borderTopWidth: 3,
							borderBottomWidth: 3,
							backgroundColor: "#A4EACA22",
						}}
					/>
					{handle("start")}
					{handle("end")}
				</Animated.View>
			</View>
		</View>
	);
}
