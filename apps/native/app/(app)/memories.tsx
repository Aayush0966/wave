import { useChatStore } from "@wave/state";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	cancelAnimation,
	Easing,
	FadeIn,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import StickerImage from "@/components/chat/StickerImage";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { useMemories } from "@/hooks/useMemories";
import { mediaSource } from "@/lib/chat-media";
import { haptics } from "@/lib/haptics";
import { openChat } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";

const SLIDE_MS = 5500;

type Slide = {
	groupKey: string;
	label: string;
	chatId: string;
	peer: { id: string; name: string; image: string | null } | null;
	item: {
		id: string;
		content: string | null;
		messageType: string;
		createdAt: string | Date;
		fromMe: boolean;
		attachmentUrl: string | null;
	};
};

function Progress({
	count,
	index,
	progress,
}: {
	count: number;
	index: number;
	progress: ReturnType<typeof useSharedValue<number>>;
}) {
	const fill = useAnimatedStyle(() => ({
		width: `${progress.value * 100}%`,
	}));
	return (
		<View className="flex-row gap-1">
			{Array.from({ length: count }, (_, slide) => (
				<View
					key={slide}
					className="h-[3px] flex-1 overflow-hidden rounded-full"
					style={{ backgroundColor: "rgba(255,255,255,0.3)" }}
				>
					{slide < index ? (
						<View className="h-full w-full bg-white" />
					) : slide === index ? (
						<Animated.View className="h-full bg-white" style={fill} />
					) : null}
				</View>
			))}
		</View>
	);
}

/** Memories as full-screen stories: tap to move, hold to pause, open any of them in its chat. */
export default function MemoriesScreen() {
	const { start } = useLocalSearchParams<{ start?: string }>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const memories = useMemories();
	const slides = useMemo<Slide[]>(
		() =>
			(memories.data ?? []).flatMap((group) =>
				group.items.map((item) => ({
					groupKey: group.key,
					label: group.label,
					chatId: group.chatId,
					peer: group.peer,
					item,
				})),
			),
		[memories.data],
	);
	const [index, setIndex] = useState(() => 0);
	const [started, setStarted] = useState(false);
	useEffect(() => {
		if (started || !slides.length) return;
		const first = slides.findIndex((slide) => slide.groupKey === start);
		setIndex(Math.max(0, first));
		setStarted(true);
	}, [slides, start, started]);

	const progress = useSharedValue(0);
	const slide = slides[index];
	const close = () =>
		router.canGoBack() ? router.back() : router.replace("/");
	const go = (delta: number) => {
		const next = index + delta;
		if (next < 0) {
			progress.value = 0;
			return;
		}
		if (next >= slides.length) {
			close();
			return;
		}
		haptics.tap();
		setIndex(next);
	};
	// biome-ignore lint/correctness/useExhaustiveDependencies: Restart the timer per slide.
	useEffect(() => {
		if (!started || !slide) return;
		progress.value = 0;
		progress.value = withTiming(
			1,
			{ duration: SLIDE_MS, easing: Easing.linear },
			(done) => {
				if (done) runOnJS(go)(1);
			},
		);
		return () => cancelAnimation(progress);
	}, [index, started, slide?.item.id]);

	const hold = Gesture.LongPress()
		.minDuration(180)
		.onStart(() => {
			cancelAnimation(progress);
		})
		.onFinalize(() => {
			const remaining = 1 - progress.value;
			progress.value = withTiming(
				1,
				{ duration: SLIDE_MS * remaining, easing: Easing.linear },
				(done) => {
					if (done) runOnJS(go)(1);
				},
			);
		});
	const tap = Gesture.Tap().onEnd((event) => {
		runOnJS(go)(event.x < width / 3 ? -1 : 1);
	});
	const swipeDown = Gesture.Pan()
		.activeOffsetY(30)
		.onEnd((event) => {
			if (event.translationY > 90) runOnJS(close)();
		});
	const gesture = Gesture.Race(swipeDown, Gesture.Exclusive(hold, tap));

	if (!slide)
		return (
			<View className="flex-1 items-center justify-center gap-4 bg-black">
				<Text variant="caption" style={{ color: "#FFFFFF" }}>
					{memories.isPending
						? "Loading memories…"
						: memories.isError
							? "Couldn’t load memories."
							: "No memories today."}
				</Text>
				{memories.isError && (
					<Button
						label="Try again"
						pending={memories.isFetching}
						onPress={() => void memories.refetch()}
					/>
				)}
				<Button label="Close" variant="secondary" onPress={close} />
			</View>
		);
	const { item } = slide;
	const date = new Date(item.createdAt);
	return (
		<View className="flex-1 bg-black">
			<GestureDetector gesture={gesture}>
				<View className="flex-1">
					<Animated.View
						key={item.id}
						entering={FadeIn.duration(260)}
						style={StyleSheet.absoluteFill}
						className="items-center justify-center"
					>
						{item.messageType === "IMAGE" && item.attachmentUrl ? (
							<Image
								source={mediaSource(item.attachmentUrl)}
								contentFit="contain"
								transition={180}
								style={StyleSheet.absoluteFill}
								accessibilityLabel="Shared photo"
							/>
						) : item.messageType === "STICKER" && item.attachmentUrl ? (
							<StickerImage url={item.attachmentUrl} size={240} pop />
						) : (
							<View
								className="mx-6 rounded-3xl px-6 py-8"
								style={{
									backgroundColor: item.fromMe ? colors.bubbleOwn : "#1C2024",
								}}
							>
								<Text
									style={{
										color: item.fromMe ? colors.bubbleOwnForeground : "#FFFFFF",
										fontSize: 24,
										lineHeight: 32,
									}}
									className="font-display"
								>
									{item.content}
								</Text>
							</View>
						)}
					</Animated.View>
				</View>
			</GestureDetector>
			<View
				pointerEvents="box-none"
				className="absolute right-0 left-0 gap-3 px-3"
				style={{ top: insets.top + 8 }}
			>
				<Progress count={slides.length} index={index} progress={progress} />
				<View className="flex-row items-center gap-3">
					<Avatar
						name={slide.peer?.name ?? "?"}
						image={slide.peer?.image ?? null}
						size="sm"
					/>
					<View className="flex-1">
						<Text variant="label" style={{ color: "#FFFFFF" }}>
							{slide.label}
						</Text>
						<Text variant="meta" style={{ color: "rgba(255,255,255,0.75)" }}>
							{item.fromMe ? "You" : (slide.peer?.name ?? "")} ·{" "}
							{date.toLocaleDateString([], {
								month: "long",
								day: "numeric",
								year: "numeric",
							})}{" "}
							at{" "}
							{date.toLocaleTimeString([], {
								hour: "numeric",
								minute: "2-digit",
							})}
						</Text>
					</View>
					<IconButton
						icon="close"
						label="Close memories"
						tone="onMedia"
						onPress={close}
					/>
				</View>
			</View>
			<View
				pointerEvents="box-none"
				className="absolute right-0 left-0 items-center"
				style={{ bottom: insets.bottom + 20 }}
			>
				<View>
					<Button
						label="Open in chat"
						compact
						onPress={() => {
							router.back();
							openChat(slide.chatId);
							setTimeout(
								() =>
									useChatStore.getState().focusMessage(slide.chatId, item.id),
								400,
							);
						}}
					/>
				</View>
			</View>
		</View>
	);
}
