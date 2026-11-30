import { Ionicons } from "@expo/vector-icons";
import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import { useEffect, useRef } from "react";
import { Pressable, type PressableInstance, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	Extrapolation,
	FadeInDown,
	interpolate,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { formatTime, isUnsent, mediaLabel } from "@/lib/message-format";
import { springs, useTheme } from "@/lib/theme";
import MessageMedia from "./MessageMedia";
import MessageReactions from "./MessageReactions";

const REPLY_THRESHOLD = 56;

export type BubbleRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

const STATUS = {
	PENDING: { icon: "time-outline", label: "Sending" },
	SENT: { icon: "checkmark", label: "Sent" },
	DELIVERED: { icon: "checkmark-done", label: "Delivered" },
	SEEN: { icon: "checkmark-done", label: "Seen" },
} as const;

/** The bubble alone, so the long-press overlay can render an identical copy. */
export function MessageBubble({
	message,
	own,
	groupedWithOlder = false,
	groupedWithNewer = false,
	participantNames,
	currentUserId,
}: {
	message: MessageFull;
	own: boolean;
	groupedWithOlder?: boolean;
	groupedWithNewer?: boolean;
	participantNames: Readonly<Record<string, string>>;
	currentUserId: string;
}) {
	const { colors } = useTheme();
	const replyHidden = useChatStore(
		(state) => !!state.hiddenMessageIds[message.replyToId ?? ""],
	);
	const unsent = isUnsent(message);
	const status =
		STATUS[message.seenBy.length > 0 ? "SEEN" : message.messageStatus];
	const big = 20;
	const tight = 6;
	const corners = own
		? {
				borderTopRightRadius: groupedWithOlder ? tight : big,
				borderBottomRightRadius: groupedWithNewer ? tight : big,
			}
		: {
				borderTopLeftRadius: groupedWithOlder ? tight : big,
				borderBottomLeftRadius: groupedWithNewer ? tight : big,
			};
	const hasMedia = message.MessageAttachment.length > 0 && !unsent;
	const metaColor = own ? colors.bubbleOwnForeground : colors.muted;

	if (unsent)
		return (
			<View
				style={[
					{
						borderRadius: big,
						borderWidth: 1,
						borderStyle: "dashed",
						borderColor: colors.border,
						paddingHorizontal: 14,
						paddingVertical: 9,
					},
					corners,
				]}
			>
				<Text variant="caption" tone="muted" className="italic">
					Message unsent
				</Text>
			</View>
		);

	return (
		<View
			style={[
				{
					borderRadius: big,
					backgroundColor: own ? colors.bubbleOwn : colors.raised,
					padding: hasMedia ? 4 : 0,
					overflow: "hidden",
				},
				corners,
			]}
		>
			{message.replyToId && (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Show the original message"
					onPress={() =>
						message.replyToId &&
						useChatStore
							.getState()
							.focusMessage(message.chatId, message.replyToId)
					}
					style={{
						margin: hasMedia ? 0 : 4,
						marginBottom: hasMedia ? 4 : 0,
						borderRadius: 14,
						borderLeftWidth: 3,
						borderLeftColor: own ? colors.bubbleOwnForeground : colors.accent,
						backgroundColor: own ? "rgba(0,0,0,0.14)" : colors.background,
						paddingHorizontal: 10,
						paddingVertical: 6,
					}}
				>
					<Text
						variant="meta"
						tone={own ? "onAccent" : "accent"}
						numberOfLines={1}
					>
						{message.replyTo?.senderId === currentUserId
							? "You"
							: (message.replyTo &&
									participantNames[message.replyTo.senderId]) ||
								"Reply"}
					</Text>
					<Text
						variant="caption"
						tone={own ? "onAccent" : "muted"}
						numberOfLines={2}
						style={{ opacity: 0.85 }}
					>
						{(!replyHidden && message.replyTo?.content) ||
							(!replyHidden && message.replyTo
								? mediaLabel(message.replyTo.messageType)
								: "Original message unavailable")}
					</Text>
				</Pressable>
			)}
			{hasMedia && (
				<MessageMedia
					attachments={message.MessageAttachment}
					kind={message.messageType}
					alt={message.content || "Shared image"}
				/>
			)}
			<View
				style={{
					paddingHorizontal: hasMedia ? 10 : 14,
					paddingTop: message.content ? (hasMedia ? 6 : 9) : 4,
					paddingBottom: hasMedia ? 4 : 8,
				}}
			>
				{!!message.content && (
					<Text variant="body" tone={own ? "onAccent" : "default"}>
						{message.content}
					</Text>
				)}
				<View className="mt-0.5 flex-row items-center justify-end gap-1 self-end">
					{message.editedAt && (
						<Text variant="meta" style={{ color: metaColor, opacity: 0.7 }}>
							edited ·
						</Text>
					)}
					<Text variant="meta" style={{ color: metaColor, opacity: 0.7 }}>
						{formatTime(message.createdAt)}
					</Text>
					{own && (
						<Ionicons
							name={status.icon}
							size={14}
							accessibilityLabel={status.label}
							color={
								status === STATUS.SEEN
									? colors.seen
									: colors.bubbleOwnForeground
							}
							style={{ opacity: status === STATUS.SEEN ? 1 : 0.7 }}
						/>
					)}
				</View>
			</View>
		</View>
	);
}

type MessageProps = {
	message: MessageFull;
	currentUserId: string;
	participantNames: Readonly<Record<string, string>>;
	groupedWithOlder: boolean;
	groupedWithNewer: boolean;
	highlighted: boolean;
	animateIn: boolean;
	onOpenActions: (message: MessageFull, rect: BubbleRect) => void;
};

const Message = ({
	message,
	currentUserId,
	participantNames,
	groupedWithOlder,
	groupedWithNewer,
	highlighted,
	animateIn,
	onOpenActions,
}: MessageProps) => {
	const { colors } = useTheme();
	const own = message.senderId === currentUserId;
	const unsent = isUnsent(message);
	const pending = message.id.startsWith("temp-");
	const bubbleRef = useRef<PressableInstance>(null);
	const drag = useSharedValue(0);
	const crossed = useSharedValue(false);
	const press = useSharedValue(1);
	const flash = useSharedValue(0);

	useEffect(() => {
		if (!highlighted) return;
		flash.value = withSequence(
			withTiming(1, { duration: 180 }),
			withTiming(1, { duration: 1400 }),
			withTiming(0, { duration: 900 }),
		);
	}, [highlighted, flash]);

	const reply = () =>
		useChatStore.getState().setReplyDraft(message.chatId, message);
	// Rightward drag reveals the reply arrow; releasing past the threshold quotes the message.
	const swipe = Gesture.Pan()
		.enabled(!unsent && !pending)
		.activeOffsetX(14)
		.failOffsetX(-14)
		.failOffsetY([-12, 12])
		.onChange((event) => {
			const next = Math.max(0, event.translationX);
			drag.value =
				next < REPLY_THRESHOLD
					? next
					: REPLY_THRESHOLD + (next - REPLY_THRESHOLD) * 0.25;
			const over = drag.value >= REPLY_THRESHOLD;
			if (over && !crossed.value) runOnJS(haptics.tap)();
			crossed.value = over;
		})
		.onEnd(() => {
			if (crossed.value) runOnJS(reply)();
			crossed.value = false;
			drag.value = withSpring(0, springs.snappy);
		});

	const row = useAnimatedStyle(() => ({
		transform: [{ translateX: drag.value }, { scale: press.value }],
	}));
	const arrow = useAnimatedStyle(() => ({
		opacity: interpolate(
			drag.value,
			[16, REPLY_THRESHOLD],
			[0, 1],
			Extrapolation.CLAMP,
		),
		transform: [
			{
				scale: interpolate(
					drag.value,
					[16, REPLY_THRESHOLD],
					[0.5, 1],
					Extrapolation.CLAMP,
				),
			},
		],
	}));
	const highlight = useAnimatedStyle(() => ({ opacity: flash.value * 0.9 }));

	const openActions = () => {
		if (pending) return;
		haptics.lift();
		bubbleRef.current?.measureInWindow((x, y, width, height) =>
			onOpenActions(message, { x, y, width, height }),
		);
	};

	return (
		<Animated.View
			entering={
				animateIn
					? FadeInDown.duration(180).withInitialValues({
							opacity: 0.75,
							transform: [{ translateY: 8 }],
						})
					: undefined
			}
			style={{ marginTop: groupedWithOlder ? 2 : 10 }}
		>
			<Animated.View
				pointerEvents="none"
				style={[
					{
						position: "absolute",
						top: -3,
						bottom: -3,
						left: 0,
						right: 0,
						backgroundColor: colors.accentSoft,
					},
					highlight,
				]}
			/>
			<Animated.View
				pointerEvents="none"
				style={[
					{
						position: "absolute",
						left: 14,
						top: 0,
						bottom: 0,
						justifyContent: "center",
					},
					arrow,
				]}
			>
				<View className="h-8 w-8 items-center justify-center rounded-full bg-raised">
					<Ionicons name="arrow-undo" size={16} color={colors.accentInk} />
				</View>
			</Animated.View>
			<GestureDetector gesture={swipe}>
				<Animated.View
					style={[
						{
							paddingHorizontal: 12,
							flexDirection: "row",
							justifyContent: own ? "flex-end" : "flex-start",
						},
						row,
					]}
				>
					<Pressable
						ref={bubbleRef}
						accessibilityRole="button"
						accessibilityHint="Long press for reactions, reply, and more"
						accessibilityActions={[
							{ name: "longpress", label: "Message options" },
							...(!unsent && !pending
								? [{ name: "reply", label: "Reply" }]
								: []),
						]}
						onAccessibilityAction={(event) =>
							event.nativeEvent.actionName === "reply" ? reply() : openActions()
						}
						delayLongPress={260}
						onPressIn={() => {
							if (!pending) press.value = withTiming(0.97, { duration: 260 });
						}}
						onPressOut={() => {
							press.value = withSpring(1, springs.snappy);
						}}
						onLongPress={openActions}
						style={{ maxWidth: "80%", opacity: pending ? 0.75 : 1 }}
					>
						<MessageBubble
							message={message}
							own={own}
							groupedWithOlder={groupedWithOlder}
							groupedWithNewer={groupedWithNewer}
							participantNames={participantNames}
							currentUserId={currentUserId}
						/>
					</Pressable>
				</Animated.View>
			</GestureDetector>
			{!unsent && (
				<MessageReactions
					message={message}
					currentUserId={currentUserId}
					own={own}
				/>
			)}
		</Animated.View>
	);
};

export default Message;
