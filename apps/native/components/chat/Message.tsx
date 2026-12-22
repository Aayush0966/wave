import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { isEmojiMessage } from "@wave/db/schemas/message.schemas";
import { detectEffect, useChatStore } from "@wave/state";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
	withTiming,
} from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useConversationColors } from "@/lib/chat-appearance";
import { useEffectsStore } from "@/lib/effects";
import { haptics } from "@/lib/haptics";
import {
	formatTime,
	isUnsent,
	MESSAGE_LONG_PRESS_MS,
	mediaLabel,
} from "@/lib/message-format";
import { motion, useTheme } from "@/lib/theme";
import { DrawingCard } from "./DrawingGame";
import HeartBurst from "./HeartBurst";
import LocationBubble from "./LocationBubble";
import MessageMedia from "./MessageMedia";
import MessageReactions, { useReact } from "./MessageReactions";
import MessageText from "./MessageText";
import StickerImage from "./StickerImage";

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
} as const;

/** The bubble alone, so the long-press overlay can render an identical copy. */
export function MessageBubble({
	onImageLongPress,
	message,
	own,
	groupedWithOlder = false,
	groupedWithNewer = false,
	participantNames,
	currentUserId,
	popSticker = false,
}: {
	popSticker?: boolean;
	onImageLongPress?: () => void;
	message: MessageFull;
	own: boolean;
	groupedWithOlder?: boolean;
	groupedWithNewer?: boolean;
	participantNames: Readonly<Record<string, string>>;
	currentUserId: string;
}) {
	const { colors, dark, landscape } = useTheme();
	const replyHidden = useChatStore(
		(state) => !!state.hiddenMessageIds[message.replyToId ?? ""],
	);
	const unsent = isUnsent(message);
	const status = STATUS[message.messageStatus];
	const seen = message.seenBy.some(
		(receipt) => receipt.chatParticipantId !== message.senderId,
	);
	const big = landscape ? 16 : 24;
	const tight = 8;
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
	const isPhoto = hasMedia && message.messageType === "IMAGE";
	const isSticker = hasMedia && message.messageType === "STICKER";
	const isLocation = hasMedia && message.messageType === "LOCATION";
	const isDrawing = message.messageType === "DRAWING";
	const effect = useMemo(
		() => detectEffect(message.content),
		[message.content],
	);
	const isSending = message.id.startsWith("temp-");
	const emojiOnly = !hasMedia && !unsent && isEmojiMessage(message.content);
	const unframed = isPhoto || emojiOnly || isSticker;
	const photoCaption = isPhoto && !!message.content?.trim();
	const ownBubble = own && (!unframed || photoCaption);
	const outsideTime =
		landscape && (!dark || unframed || message.messageType === "AUDIO");
	const metaColor =
		ownBubble && !outsideTime ? colors.bubbleOwnForeground : colors.muted;
	const incoming = landscape ? colors.surface : colors.raised;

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

	const metadata = (
		<View
			className="mt-0.5 flex-row items-center gap-1"
			style={{
				alignSelf: own || !outsideTime ? "flex-end" : "flex-start",
				paddingHorizontal: outsideTime ? 10 : 0,
			}}
		>
			{effect && (
				<Ionicons
					name="sparkles"
					size={11}
					color={metaColor}
					style={{ opacity: landscape ? 1 : 0.7 }}
					accessibilityLabel="Has a screen effect. Tap to replay."
				/>
			)}
			{message.editedAt && (
				<Text
					variant="meta"
					style={{ color: metaColor, opacity: landscape ? 1 : 0.7 }}
				>
					edited ·
				</Text>
			)}
			<Text
				variant="meta"
				style={{ color: metaColor, opacity: landscape ? 1 : 0.7 }}
			>
				{formatTime(message.createdAt)}
			</Text>
			{own && !seen && (
				<Ionicons
					name={status.icon}
					size={14}
					accessibilityLabel={status.label}
					color={metaColor}
					style={{ opacity: landscape ? 1 : 0.7 }}
				/>
			)}
		</View>
	);
	return (
		<View>
			<View
				style={[
					{
						borderRadius: big,
						backgroundColor: unframed
							? "transparent"
							: own
								? colors.bubbleOwn
								: incoming,
						padding: hasMedia && !isPhoto && !isSticker ? 4 : 0,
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
							borderLeftColor: ownBubble
								? colors.bubbleOwnForeground
								: colors.accent,
							backgroundColor: ownBubble
								? "rgba(0,0,0,0.14)"
								: colors.background,
							paddingHorizontal: 10,
							paddingVertical: 6,
						}}
					>
						<Text
							variant="meta"
							style={{
								color: ownBubble
									? colors.bubbleOwnForeground
									: colors.accentInk,
							}}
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
							numberOfLines={2}
							style={{
								color: ownBubble ? colors.bubbleOwnForeground : colors.muted,
								opacity: 0.85,
							}}
						>
							{(!replyHidden && message.replyTo?.content) ||
								(!replyHidden && message.replyTo
									? mediaLabel(message.replyTo.messageType)
									: "Original message unavailable")}
						</Text>
					</Pressable>
				)}
				{isSticker && message.MessageAttachment[0] && (
					<StickerImage
						url={message.MessageAttachment[0].attachmentUrl}
						pop={popSticker}
					/>
				)}
				{isLocation && message.MessageAttachment[0] && (
					<LocationBubble
						uri={message.MessageAttachment[0].attachmentUrl}
						label={message.content}
						foreground={own ? colors.bubbleOwnForeground : colors.foreground}
						muted={own ? colors.bubbleOwnForeground : colors.muted}
					/>
				)}
				{isDrawing && (
					<DrawingCard chatId={message.chatId} messageId={message.id} />
				)}
				{hasMedia &&
					message.messageType !== "STICKER" &&
					message.messageType !== "LOCATION" &&
					message.messageType !== "CALL" &&
					message.messageType !== "DRAWING" &&
					message.messageType !== "SYSTEM" && (
						<MessageMedia
							attachments={message.MessageAttachment}
							kind={message.messageType}
							pending={isSending}
							clientMessageId={message.clientMessageId}
							messageId={message.id}
							chatId={message.chatId}
							alignEnd={own}
							onImageLongPress={onImageLongPress}
							alt={message.content || "Shared image"}
							foreground={own ? colors.bubbleOwnForeground : colors.foreground}
						/>
					)}
				{(!outsideTime ||
					!!message.content ||
					message.messageType === "CALL") && (
					<View
						style={{
							paddingHorizontal: hasMedia && !photoCaption ? 10 : 14,
							paddingTop:
								message.content && !isLocation
									? photoCaption || !hasMedia
										? 9
										: 6
									: 4,
							paddingBottom: hasMedia && !photoCaption ? 4 : 8,
							...(photoCaption && {
								alignSelf: own ? "flex-end" : "flex-start",
								marginTop: 3,
								borderRadius: big,
								backgroundColor: own ? colors.bubbleOwn : incoming,
								...corners,
							}),
						}}
					>
						{message.messageType === "CALL" ? (
							<View className="flex-row items-center gap-2">
								<Ionicons
									name={
										message.callKind === "video"
											? "videocam-outline"
											: "call-outline"
									}
									size={16}
									color={
										ownBubble ? colors.bubbleOwnForeground : colors.foreground
									}
								/>
								<Text
									variant="body"
									className="shrink"
									style={ownBubble && { color: colors.bubbleOwnForeground }}
								>
									{message.content}
								</Text>
							</View>
						) : (
							!!message.content &&
							!isDrawing &&
							!isLocation && (
								<MessageText
									content={message.content}
									style={[
										ownBubble && { color: colors.bubbleOwnForeground },
										landscape &&
											ownBubble &&
											!dark && {
												fontFamily: "InstrumentSerif_400Regular",
												fontSize: 20,
												lineHeight: 24,
											},
										emojiOnly && { fontSize: 32, lineHeight: 43 },
									]}
								/>
							)
						)}
						{!outsideTime && metadata}
					</View>
				)}
			</View>
			{outsideTime && metadata}
		</View>
	);
}

type MessageProps = {
	showingInMenu: boolean;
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
	showingInMenu,
	message,
	currentUserId,
	participantNames,
	groupedWithOlder,
	groupedWithNewer,
	highlighted,
	animateIn,
	onOpenActions,
}: MessageProps) => {
	const colors = useConversationColors();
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
	const effect = useMemo(
		() => detectEffect(message.content),
		[message.content],
	);
	const { react, ownReaction } = useReact(message, currentUserId);
	const [burst, setBurst] = useState<{
		x: number;
		y: number;
		key: number;
	} | null>(null);
	const heartAt = (x: number, y: number) => {
		haptics.lift();
		setBurst({ x, y, key: Date.now() });
		if (ownReaction?.emoji !== "❤️") react("❤️");
	};
	const replayEffect = () => {
		if (effect) useEffectsStore.getState().play(effect);
	};
	const clearBurst = useCallback(() => setBurst(null), []);
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.maxDelay(260)
		.enabled(!unsent && !pending)
		.onEnd((event, success) => {
			if (success) runOnJS(heartAt)(event.x, event.y);
		});
	const singleTap = Gesture.Tap()
		.enabled(!!effect && !unsent)
		.onEnd((_event, success) => {
			if (success) runOnJS(replayEffect)();
		});
	const direction = own ? -1 : 1;
	const swipe = Gesture.Pan()
		.enabled(!unsent && !pending)
		.activeOffsetX(direction * 14)
		.failOffsetX(-direction * 14)
		.failOffsetY([-12, 12])
		.onChange((event) => {
			const next = Math.max(0, direction * event.translationX);
			drag.value =
				next < REPLY_THRESHOLD
					? next
					: REPLY_THRESHOLD + (next - REPLY_THRESHOLD) * 0.25;
			const over = drag.value >= REPLY_THRESHOLD;
			if (over && !crossed.value) runOnJS(haptics.tap)();
			crossed.value = over;
		})
		.onEnd((_event, success) => {
			if (success && crossed.value) runOnJS(reply)();
		})
		.onFinalize(() => {
			crossed.value = false;
			drag.value = withTiming(0, motion.quick);
		});

	const row = useAnimatedStyle(() => ({
		transform: [{ translateX: direction * drag.value }, { scale: press.value }],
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
						...(own ? { right: 14 } : { left: 14 }),
						top: 0,
						bottom: 0,
						justifyContent: "center",
					},
					arrow,
				]}
			>
				<View className="h-8 w-8 items-center justify-center rounded-full bg-raised">
					<Ionicons
						name={own ? "arrow-undo" : "arrow-redo"}
						size={16}
						color={colors.accentInk}
					/>
				</View>
			</Animated.View>
			<GestureDetector
				gesture={Gesture.Simultaneous(
					swipe,
					Gesture.Exclusive(doubleTap, singleTap),
				)}
			>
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
						accessibilityElementsHidden={showingInMenu}
						importantForAccessibility={
							showingInMenu ? "no-hide-descendants" : "auto"
						}
						accessibilityRole="button"
						accessibilityHint="Long press for reactions, reply, and more"
						accessibilityActions={[
							{ name: "longpress", label: "Message options" },
							...(!unsent && !pending
								? [
										{ name: "reply", label: "Reply" },
										{ name: "heart", label: "Love this message" },
									]
								: []),
							...(effect ? [{ name: "effect", label: "Replay effect" }] : []),
						]}
						onAccessibilityAction={(event) => {
							const action = event.nativeEvent.actionName;
							if (action === "reply") reply();
							else if (action === "heart") {
								if (ownReaction?.emoji !== "❤️") react("❤️");
							} else if (action === "effect") replayEffect();
							else openActions();
						}}
						delayLongPress={MESSAGE_LONG_PRESS_MS}
						onPressIn={() => {
							if (!pending) press.value = withTiming(0.97, { duration: 260 });
						}}
						onPressOut={() => {
							press.value = withTiming(1, motion.quick);
						}}
						onLongPress={openActions}
						style={{
							maxWidth: message.messageType === "IMAGE" ? "94%" : "84%",
							opacity: showingInMenu
								? 0
								: pending && message.messageType !== "IMAGE"
									? 0.75
									: 1,
						}}
					>
						<MessageBubble
							onImageLongPress={openActions}
							message={message}
							own={own}
							groupedWithOlder={groupedWithOlder}
							groupedWithNewer={groupedWithNewer}
							participantNames={participantNames}
							currentUserId={currentUserId}
							popSticker={animateIn}
						/>
					</Pressable>
					{burst && (
						<HeartBurst
							key={burst.key}
							x={burst.x}
							y={burst.y}
							onDone={clearBurst}
						/>
					)}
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

export default memo(Message);
