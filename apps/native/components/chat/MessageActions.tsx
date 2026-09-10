import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { MESSAGE_REACTION_EMOJIS } from "@wave/db/schemas/message.schemas";
import { useChatStore } from "@wave/state";
import { BlurView } from "expo-blur";
import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Modal,
	Pressable,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	Easing,
	FadeIn,
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
	ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { deserializeMessage } from "@/lib/deserialize-message";
import { haptics } from "@/lib/haptics";
import {
	type MessageActionMode,
	messageActionPresentation,
} from "@/lib/message-action-mode";
import { isUnsent } from "@/lib/message-format";
import { motion, useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { type BubbleRect, MessageBubble } from "./Message";
import { useReact } from "./MessageReactions";

const BAR_HEIGHT = 52;
const ITEM_HEIGHT = 48;
const MENU_WIDTH = 232;
const GAP = 10;

type Target = { message: MessageFull; rect: BubbleRect };

function MenuItem({
	label,
	icon,
	onPress,
	destructive = false,
	pending = false,
	disabled = false,
	first = false,
}: {
	label: string;
	icon: IconName;
	onPress: () => void;
	destructive?: boolean;
	pending?: boolean;
	disabled?: boolean;
	first?: boolean;
}) {
	const { colors } = useTheme();
	const color = destructive ? colors.danger : colors.foreground;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ disabled, busy: pending }}
			disabled={disabled}
			onPress={onPress}
			className={`flex-row items-center justify-between px-4 active:bg-raised ${first ? "" : "border-border border-t"}`}
			style={{ height: ITEM_HEIGHT, opacity: disabled && !pending ? 0.5 : 1 }}
		>
			<Text variant="body" tone={destructive ? "danger" : "default"}>
				{label}
			</Text>
			{pending ? (
				<ActivityIndicator size="small" color={color} />
			) : (
				<Ionicons name={icon} size={19} color={color} />
			)}
		</Pressable>
	);
}

function Overlay({
	target,
	currentUserId,
	participantNames,
	onRevealMessage,
	onInfo,
	onClose,
}: {
	target: Target;
	currentUserId: string;
	participantNames: Readonly<Record<string, string>>;
	onRevealMessage?: () => void;
	onInfo?: (message: MessageFull) => void;
	onClose: () => void;
}) {
	const { dark } = useTheme();
	const insets = useSafeAreaInsets();
	const screen = useWindowDimensions();
	const { rect } = target;
	// Read live so a reaction or edit arriving while the menu is open shows up in the preview.
	const liveMessage =
		useChatStore((state) => state.messagesById[target.message.id]) ??
		target.message;
	const [frozenMessage, setFrozenMessage] = useState<MessageFull | null>(null);
	const message = frozenMessage ?? liveMessage;
	const own = message.senderId === currentUserId;
	const unsent = isUnsent(message);
	const [mode, setMode] = useState<MessageActionMode>("main");
	const [error, setError] = useState<string | null>(null);
	const {
		react,
		ownReaction,
		disabled: reactDisabled,
	} = useReact(message, currentUserId);
	const utils = trpc.useUtils();
	const progress = useSharedValue(0);
	const lift = useSharedValue(0);
	const dissolving = useSharedValue(0);

	// Anchor vertical geometry on open so switching main -> delete or unsending never jumps the bubble.
	const [layout] = useState(() => {
		const initiallyUnsent = isUnsent(target.message);
		const initiallyOwn = target.message.senderId === currentUserId;
		const maxItems = initiallyUnsent ? 2 : initiallyOwn ? 7 : 6;
		const maxMenuHeight = maxItems * ITEM_HEIGHT + 44;
		const showBar = !initiallyUnsent;
		const minTop = insets.top + 12 + (showBar ? BAR_HEIGHT + GAP : 0);
		const availablePreviewHeight = Math.max(
			72,
			screen.height - minTop - insets.bottom - 16 - maxMenuHeight - GAP,
		);
		const previewHeight = Math.min(
			rect.height,
			screen.height * 0.42,
			availablePreviewHeight,
		);
		const maxTop =
			screen.height - insets.bottom - 16 - maxMenuHeight - GAP - previewHeight;
		return {
			showBar,
			previewHeight,
			top: Math.max(minTop, Math.min(rect.y, maxTop)),
		};
	});
	const { showBar, previewHeight, top } = layout;

	const close = (dissolve = false) => {
		if (dissolve) {
			dissolving.value = 1;
		} else {
			lift.value = withTiming(0, { duration: 160 });
		}
		progress.value = withTiming(
			0,
			{ duration: 160, easing: Easing.in(Easing.cubic) },
			(done) => {
				if (done) runOnJS(onClose)();
			},
		);
	};
	const hide = trpc.message.hide.useMutation({
		onSuccess: ({ chatId, messageId }) => {
			setFrozenMessage(liveMessage);
			onRevealMessage?.();
			useChatStore.getState().hideMessage(chatId, messageId);
			void utils.chat.getUserChats.invalidate();
			void utils.message.browse.invalidate();
			close(true);
		},
		onError: () => setError("Could not delete this message. Please try again."),
	});
	const remove = trpc.message.unsend.useMutation({
		onSuccess: (removed) => {
			useChatStore.getState().applyUnsentMessage(deserializeMessage(removed));
			void utils.chat.getUserChats.invalidate();
			void utils.message.browse.invalidate();
		},
	});
	const unsend = () => {
		setError(null);
		setFrozenMessage(message);
		setMode("unsending");
		// Per-call callbacks run only while this menu is still mounted. An old
		// request must not reveal a bubble or close a different message's menu.
		remove.mutate(
			{ messageId: message.id },
			{
				onSuccess: () => {
					onRevealMessage?.();
					close(true);
				},
				onError: () => {
					setFrozenMessage(null);
					setMode("delete");
					setError(
						"Could not delete this message for everyone. Please try again.",
					);
				},
			},
		);
	};
	const busy = hide.isPending || remove.isPending;
	const confirmed = !message.id.startsWith("temp-");
	const pins = trpc.message.getPins.useQuery(
		{ chatId: message.chatId },
		{ staleTime: 60_000, enabled: confirmed && !unsent },
	);
	const pinned = !!pins.data?.some((pin) => pin.messageId === message.id);
	const pin = trpc.message.pin.useMutation({
		onSuccess: ({ pinned: nowPinned }) => {
			haptics.lift();
			void utils.message.getPins.invalidate({ chatId: message.chatId });
			toast.success(nowPinned ? "Pinned" : "Unpinned");
			close();
		},
		onError: (pinError) => setError(pinError.message),
	});
	const savedStatus = trpc.message.savedStatus.useQuery(
		{ messageId: message.id },
		{ enabled: confirmed && !unsent },
	);
	const save = trpc.message.save.useMutation({
		onSuccess: ({ saved }) => {
			utils.message.savedStatus.setData({ messageId: message.id }, saved);
			void utils.message.browse.invalidate();
			toast.success(saved ? "Message saved" : "Removed from saved messages");
			close();
		},
		onError: () => setError("Couldn’t change this saved message. Try again."),
	});

	const sticker = message.messageType === "STICKER";
	const stickerUrl = message.MessageAttachment[0]?.attachmentUrl;
	const saveSticker = trpc.sticker.saveFromMessage.useMutation({
		onSuccess: () => {
			haptics.send();
			void utils.sticker.list.invalidate();
			toast.success("Added to your stickers");
			close();
		},
		onError: (saveError) => setError(saveError.message),
	});

	useEffect(() => {
		progress.value = withTiming(1, { duration: 200 });
		lift.value = withTiming(1, motion.quick);
	}, [progress, lift]);

	// Another client may unsend while this menu is open. Do not briefly render the
	// tombstone's "Delete for me" action in place of the original menu.
	const presentation = messageActionPresentation(
		mode,
		isUnsent(target.message),
		isUnsent(liveMessage),
	);
	const staleTarget = presentation === "dismiss";
	useEffect(() => {
		if (staleTarget) onClose();
	}, [staleTarget, onClose]);

	const side = own
		? { right: Math.max(12, screen.width - rect.x - rect.width) }
		: { left: Math.max(12, rect.x) };

	const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }));
	const bubble = useAnimatedStyle(() => {
		const fading = dissolving.value > 0.5;
		return {
			opacity: fading ? progress.value : 1,
			transform: [
				{ translateY: fading ? 0 : (rect.y - top) * (1 - lift.value) },
				{
					scale: fading ? 0.95 + progress.value * 0.08 : 1 + lift.value * 0.03,
				},
			],
		};
	});
	const chrome = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ scale: 0.92 + progress.value * 0.08 }],
	}));

	if (staleTarget) return null;
	return (
		<Modal
			transparent
			visible
			statusBarTranslucent
			navigationBarTranslucent
			animationType="none"
			onRequestClose={() => close()}
		>
			<Animated.View style={[{ flex: 1 }, backdrop]}>
				<BlurView
					intensity={dark ? 40 : 30}
					tint={dark ? "dark" : "light"}
					style={{ position: "absolute", inset: 0 }}
				/>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Close message options"
					onPress={() => close()}
					style={{
						position: "absolute",
						inset: 0,
						backgroundColor: dark ? "rgba(0,0,0,0.45)" : "rgba(10,12,14,0.18)",
					}}
				/>
			</Animated.View>

			{showBar && presentation !== "unsending" && (
				<Animated.View
					style={[
						{
							position: "absolute",
							top: top - BAR_HEIGHT - GAP,
							...side,
						},
						chrome,
					]}
				>
					<View
						accessibilityRole="toolbar"
						accessibilityLabel="Reactions"
						className="flex-row items-center gap-0.5 rounded-full border border-border bg-surface px-1.5"
						style={{ height: BAR_HEIGHT }}
					>
						{MESSAGE_REACTION_EMOJIS.map((emoji, index) => {
							const selected = ownReaction?.emoji === emoji;
							return (
								<Animated.View
									key={emoji}
									entering={ZoomIn.delay(index * 16)
										.duration(180)
										.easing(Easing.out(Easing.cubic))}
								>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`React with ${emoji}`}
										accessibilityState={{ selected, disabled: reactDisabled }}
										disabled={reactDisabled}
										onPress={() => {
											react(emoji);
											close();
										}}
										className={`h-11 w-11 items-center justify-center rounded-full ${selected ? "bg-raised" : "active:bg-raised"}`}
									>
										<Text style={{ fontSize: 26, lineHeight: 32 }}>
											{emoji}
										</Text>
									</Pressable>
								</Animated.View>
							);
						})}
					</View>
				</Animated.View>
			)}

			<Animated.View
				pointerEvents="none"
				style={[
					{
						position: "absolute",
						top,
						left: rect.x,
						width: rect.width,
						maxHeight: previewHeight,
						overflow: "hidden",
						borderRadius: 20,
					},
					bubble,
				]}
			>
				<MessageBubble
					message={message}
					own={own}
					participantNames={participantNames}
					currentUserId={currentUserId}
				/>
			</Animated.View>

			<Animated.View
				style={[
					{
						position: "absolute",
						top: top + previewHeight + GAP,
						width: MENU_WIDTH,
						...side,
					},
					chrome,
				]}
			>
				<View
					accessibilityRole="menu"
					className="overflow-hidden rounded-md border border-border bg-surface"
					style={{
						shadowColor: "#000",
						shadowOpacity: 0.2,
						shadowRadius: 24,
						shadowOffset: { width: 0, height: 12 },
						elevation: 12,
					}}
				>
					{presentation === "unsending" ? (
						<View
							accessibilityLabel="Deleting for everyone"
							accessibilityRole="progressbar"
							className="h-12 flex-row items-center justify-center gap-2"
						>
							<ActivityIndicator size="small" />
							<Text variant="body">Deleting for everyone…</Text>
						</View>
					) : presentation === "main" ? (
						<Animated.View key="main" entering={FadeIn.duration(140)}>
							{!unsent && (
								<MenuItem
									first
									label="Reply"
									icon="arrow-undo-outline"
									onPress={() => {
										useChatStore
											.getState()
											.setReplyDraft(message.chatId, message);
										close();
									}}
								/>
							)}
							{own &&
								!unsent &&
								message.messageType !== "CALL" &&
								message.messageType !== "IMAGE" && (
									<MenuItem
										label="Edit"
										icon="create-outline"
										onPress={() => {
											useChatStore
												.getState()
												.setEditDraft(message.chatId, message);
											close();
										}}
									/>
								)}
							{!unsent && sticker && !own && stickerUrl ? (
								<MenuItem
									label="Save sticker"
									icon="happy-outline"
									pending={saveSticker.isPending}
									disabled={!confirmed || saveSticker.isPending}
									onPress={() => {
										setError(null);
										saveSticker.mutate({ messageId: message.id });
									}}
								/>
							) : (
								!unsent &&
								!sticker && (
									<MenuItem
										label="Copy"
										icon="copy-outline"
										disabled={!message.content}
										onPress={() => {
											void Clipboard.setStringAsync(message.content ?? "");
											toast.success("Copied to clipboard");
											close();
										}}
									/>
								)
							)}
							{!unsent && (
								<MenuItem
									label={pinned ? "Unpin" : "Pin"}
									icon={pinned ? "pin" : "pin-outline"}
									pending={pin.isPending}
									disabled={!confirmed || pin.isPending || pins.isLoading}
									onPress={() => {
										setError(null);
										pin.mutate({ messageId: message.id, pinned: !pinned });
									}}
								/>
							)}
							{confirmed && !unsent && (
								<MenuItem
									label={
										savedStatus.data ? "Remove from saved" : "Save message"
									}
									icon={savedStatus.data ? "bookmark" : "bookmark-outline"}
									pending={save.isPending}
									disabled={save.isPending || savedStatus.isFetching}
									onPress={() => {
										setError(null);
										save.mutate({
											messageId: message.id,
											saved: !savedStatus.data,
										});
									}}
								/>
							)}
							{!unsent && onInfo && (
								<MenuItem
									label="Info"
									icon="information-circle-outline"
									disabled={!confirmed}
									onPress={() => {
										onInfo(message);
										close();
									}}
								/>
							)}
							<MenuItem
								first={unsent}
								label="Delete"
								icon="trash-outline"
								destructive
								onPress={() => setMode("delete")}
							/>
							{error && (
								<View
									accessibilityRole="alert"
									className="border-border border-t px-4 py-3"
								>
									<Text variant="caption" tone="danger">
										{error}
									</Text>
								</View>
							)}
						</Animated.View>
					) : (
						<Animated.View key="delete" entering={FadeIn.duration(140)}>
							<MenuItem
								first
								label={hide.isPending ? "Deleting…" : "Delete for me"}
								icon="eye-off-outline"
								destructive
								pending={hide.isPending}
								disabled={busy}
								onPress={() => {
									setError(null);
									hide.mutate({
										chatId: message.chatId,
										messageId: message.id,
									});
								}}
							/>
							{own && !unsent && (
								<MenuItem
									label="Delete for everyone"
									icon="trash-outline"
									destructive
									disabled={busy}
									onPress={unsend}
								/>
							)}
							{error && (
								<View
									accessibilityRole="alert"
									className="border-border border-t px-4 py-3"
								>
									<Text variant="caption" tone="danger">
										{error}
									</Text>
								</View>
							)}
						</Animated.View>
					)}
				</View>
			</Animated.View>
		</Modal>
	);
}

/** Long-press menu: reactions above the lifted bubble, actions below. */
export default function MessageActions({
	target,
	currentUserId,
	participantNames,
	onRevealMessage,
	onInfo,
	onClose,
}: {
	target: Target | null;
	currentUserId: string;
	participantNames: Readonly<Record<string, string>>;
	onRevealMessage?: () => void;
	onInfo?: (message: MessageFull) => void;
	onClose: () => void;
}) {
	if (!target) return null;
	return (
		<Overlay
			key={target.message.id}
			target={target}
			currentUserId={currentUserId}
			participantNames={participantNames}
			onRevealMessage={onRevealMessage}
			onInfo={onInfo}
			onClose={onClose}
		/>
	);
}
