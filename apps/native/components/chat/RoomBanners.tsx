import Ionicons from "@expo/vector-icons/Ionicons";
import {
	countdownLabel,
	memoryDayKey,
	nextCountdown,
	togetherInfo,
	useChatStore,
} from "@wave/state";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeInDown,
	FadeOut,
	FadeOutUp,
	LinearTransition,
} from "react-native-reanimated";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useConversationColors } from "@/lib/chat-appearance";
import { playOnce } from "@/lib/effects";
import { haptics } from "@/lib/haptics";
import { mediaLabel } from "@/lib/message-format";
import { trpc } from "@/lib/trpc-client";

const enter = FadeInDown.duration(220).easing(Easing.out(Easing.cubic));

/** Pinned messages; each tap jumps to one and moves on to the next. */
export function PinnedBar({ chatId }: { chatId: string }) {
	const colors = useConversationColors();
	const pins = trpc.message.getPins.useQuery({ chatId }, { staleTime: 60_000 });
	const items = pins.data ?? [];
	const [index, setIndex] = useState(0);
	const current = items[index % Math.max(items.length, 1)];
	if (!current) return null;
	const preview =
		current.message.content?.trim() ||
		mediaLabel(current.message.messageType) ||
		"Message";
	return (
		<Animated.View entering={enter} exiting={FadeOutUp.duration(160)}>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Pinned message ${index + 1} of ${items.length}: ${preview}`}
				accessibilityHint="Shows it in the conversation"
				onPress={() => {
					haptics.tap();
					useChatStore.getState().focusMessage(chatId, current.messageId);
					setIndex((value) => (value + 1) % items.length);
				}}
				className="flex-row items-center gap-3 px-4 py-2 active:opacity-70"
				style={{
					backgroundColor: colors.surface,
					borderBottomWidth: 0.5,
					borderBottomColor: colors.border,
				}}
			>
				<View className="gap-[3px]">
					{items.map((item, itemIndex) => (
						<View
							key={item.messageId}
							style={{
								width: 3,
								height: items.length > 1 ? 24 / items.length : 26,
								borderRadius: 2,
								backgroundColor:
									itemIndex === index % items.length
										? colors.accent
										: colors.border,
							}}
						/>
					))}
				</View>
				<View className="flex-1">
					<Text variant="meta" style={{ color: colors.accentInk }}>
						{items.length > 1
							? `Pinned · ${(index % items.length) + 1} of ${items.length}`
							: "Pinned"}
					</Text>
					<Animated.View
						key={current.messageId}
						entering={FadeIn.duration(160)}
						exiting={FadeOut.duration(100)}
					>
						<Text variant="caption" numberOfLines={1}>
							{preview}
						</Text>
					</Animated.View>
				</View>
				<Ionicons name="pin" size={16} color={colors.subtle} />
			</Pressable>
		</Animated.View>
	);
}

/** Days together and the next date you're both counting down to. */
export function MomentsStrip({
	chatId,
	onOpen,
}: {
	chatId: string;
	onOpen: () => void;
}) {
	const colors = useConversationColors();
	const moments = trpc.moment.list.useQuery(
		{ chatId },
		{ staleTime: 5 * 60_000 },
	);
	const list = moments.data ?? [];
	const anniversary = list.find((item) => item.kind === "anniversary");
	const next = nextCountdown(list);
	const together = anniversary ? togetherInfo(anniversary.date) : null;
	const nextToday =
		next && countdownLabel(next.date).match(/^(Today|in \d+ hours?)$/);

	// Celebrate a milestone, or the day of a countdown, once per day.
	const celebrate = together?.milestone
		? `together:${anniversary?.id}:${memoryDayKey()}`
		: nextToday
			? `countdown:${next?.id}:${memoryDayKey()}`
			: null;
	useEffect(() => {
		if (celebrate)
			void playOnce(
				celebrate,
				celebrate.startsWith("together") ? "hearts" : "confetti",
			);
	}, [celebrate]);

	if (!anniversary && !next) return null;
	const chips = [
		together && anniversary
			? {
					key: "together",
					emoji: anniversary.emoji || "💚",
					title:
						together.milestone ??
						`${together.days.toLocaleString()} ${together.days === 1 ? "day" : "days"} together`,
					highlight: !!together.milestone,
				}
			: null,
		next
			? {
					key: next.id,
					emoji: next.emoji || "✨",
					title: `${next.title} · ${countdownLabel(next.date)}`,
					highlight: !!nextToday,
				}
			: null,
	].filter((chip) => chip !== null);
	return (
		<Animated.View
			entering={enter}
			exiting={FadeOutUp.duration(160)}
			layout={LinearTransition.duration(200)}
		>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{
					gap: 8,
					paddingHorizontal: 12,
					paddingVertical: 8,
				}}
			>
				{chips.map((chip) => (
					<PressableScale
						key={chip.key}
						accessibilityRole="button"
						accessibilityLabel={chip.title}
						accessibilityHint="Opens your dates"
						onPress={() => {
							haptics.tap();
							onOpen();
						}}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
							height: 32,
							paddingHorizontal: 12,
							borderRadius: 16,
							backgroundColor: chip.highlight
								? colors.bubbleOwn
								: colors.surface,
							borderWidth: chip.highlight ? 0 : 0.5,
							borderColor: colors.border,
							shadowColor: "#000",
							shadowOpacity: 0.06,
							shadowRadius: 6,
							shadowOffset: { width: 0, height: 2 },
						}}
					>
						<Text style={{ fontSize: 15 }}>{chip.emoji}</Text>
						<Text
							variant="meta"
							numberOfLines={1}
							style={{
								color: chip.highlight
									? colors.bubbleOwnForeground
									: colors.foreground,
								maxWidth: 220,
							}}
						>
							{chip.title}
						</Text>
					</PressableScale>
				))}
			</ScrollView>
		</Animated.View>
	);
}
