import { useEvent } from "expo";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, type VideoSource, VideoView } from "expo-video";
import { useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { useVideoSource } from "@/hooks/useVideoSource";
import { mediaSource } from "@/lib/chat-media";
import { motion } from "@/lib/theme";

function Video({ url, onRetry }: { url: string; onRetry: () => void }) {
	const { source, failed } = useVideoSource(url);
	if (failed) return <VideoFailure onRetry={onRetry} />;
	if (!source) return <ActivityIndicator className="flex-1" color="white" />;
	return <PlayingVideo source={source} onRetry={onRetry} />;
}

function VideoFailure({ onRetry }: { onRetry: () => void }) {
	return (
		<View className="flex-1 justify-center bg-background">
			<EmptyState icon="alert-circle-outline" title="Couldn’t play this video">
				<Button label="Retry" onPress={onRetry} />
			</EmptyState>
		</View>
	);
}

function PlayingVideo({
	source,
	onRetry,
}: {
	source: VideoSource;
	onRetry: () => void;
}) {
	const player = useVideoPlayer(source, (instance) => instance.play());
	const { status } = useEvent(player, "statusChange", {
		status: player.status,
	});
	if (status === "error") return <VideoFailure onRetry={onRetry} />;
	return (
		<VideoView
			player={player}
			nativeControls
			contentFit="contain"
			accessibilityLabel="Shared video"
			style={{ flex: 1 }}
		/>
	);
}

/** Full-screen viewer: pinch or double-tap to zoom, drag down to close. */
export default function MediaScreen() {
	const { url, kind } = useLocalSearchParams<{ url: string; kind: string }>();
	const insets = useSafeAreaInsets();
	const { height } = useWindowDimensions();
	const scale = useSharedValue(1);
	const savedScale = useSharedValue(1);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const dim = useSharedValue(1);

	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const retry = () => {
		setFailed(false);
		setAttempt((value) => value + 1);
	};
	const close = () =>
		router.canGoBack() ? router.back() : router.replace("/");
	const pinch = Gesture.Pinch()
		.onUpdate((event) => {
			scale.value = Math.max(1, Math.min(4, savedScale.value * event.scale));
		})
		.onEnd(() => {
			if (scale.value <= 1.02) {
				scale.value = withTiming(1, motion.quick);
				savedScale.value = 1;
				x.value = withTiming(0, motion.quick);
				y.value = withTiming(0, motion.quick);
			} else {
				savedScale.value = scale.value;
			}
		});
	const pan = Gesture.Pan()
		.onChange((event) => {
			x.value += event.changeX;
			y.value += event.changeY;
			if (scale.value <= 1)
				dim.value = Math.max(0.3, 1 - Math.abs(y.value) / height);
		})
		.onEnd((event) => {
			if (
				scale.value <= 1 &&
				(Math.abs(y.value) > 120 || Math.abs(event.velocityY) > 1000)
			) {
				dim.value = withTiming(0, { duration: 160 });
				y.value = withTiming(
					Math.sign(y.value || 1) * height,
					{ duration: 180 },
					(done) => {
						if (done) runOnJS(close)();
					},
				);
				return;
			}
			if (scale.value <= 1) {
				x.value = withTiming(0, motion.quick);
				y.value = withTiming(0, motion.quick);
				dim.value = withTiming(1);
			}
		});
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.onEnd(() => {
			const zoomed = scale.value > 1;
			scale.value = withTiming(zoomed ? 1 : 2.5, motion.standard);
			savedScale.value = zoomed ? 1 : 2.5;
			if (zoomed) {
				x.value = withTiming(0, motion.standard);
				y.value = withTiming(0, motion.standard);
			}
		});
	const gestures = Gesture.Simultaneous(pinch, pan, doubleTap);

	const backdrop = useAnimatedStyle(() => ({ opacity: dim.value }));
	const content = useAnimatedStyle(() => ({
		transform: [
			{ translateX: x.value },
			{ translateY: y.value },
			{ scale: scale.value },
		],
	}));

	if (typeof url !== "string" || !url || failed)
		return (
			<View className="flex-1 justify-center bg-background">
				<EmptyState
					icon="image-outline"
					title={
						failed
							? "Couldn’t load this image."
							: "This attachment is unavailable."
					}
				>
					<View className="flex-row gap-2">
						{failed && <Button label="Retry" onPress={retry} />}
						<Button label="Close" variant="secondary" onPress={close} />
					</View>
				</EmptyState>
			</View>
		);
	return (
		<View className="flex-1">
			<Animated.View
				style={[
					{ position: "absolute", inset: 0, backgroundColor: "#000" },
					backdrop,
				]}
			/>
			{kind === "video" ? (
				<View
					style={{
						flex: 1,
						paddingTop: insets.top + 56,
						paddingBottom: insets.bottom,
					}}
				>
					<Video key={attempt} url={url} onRetry={retry} />
				</View>
			) : (
				<GestureDetector gesture={gestures}>
					<Animated.View style={[{ flex: 1 }, content]}>
						<Image
							key={attempt}
							onError={() => setFailed(true)}
							source={mediaSource(url)}
							contentFit="contain"
							accessibilityLabel="Shared image"
							style={{ flex: 1 }}
						/>
					</Animated.View>
				</GestureDetector>
			)}
			<View style={{ position: "absolute", top: insets.top + 8, right: 12 }}>
				<View className="rounded-full bg-black/50">
					<IconButton
						icon="close"
						label="Close"
						tone="onMedia"
						onPress={close}
					/>
				</View>
			</View>
		</View>
	);
}
