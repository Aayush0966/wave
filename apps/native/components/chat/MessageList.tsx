import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { useChatStore, useShallow } from "@wave/state";
import {
	memo,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	FlatList,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	Platform,
	Pressable,
	View,
} from "react-native";
import { KeyboardGestureArea } from "react-native-keyboard-controller";
import Animated, {
	Easing,
	FadeIn,
	ZoomIn,
	ZoomOut,
} from "react-native-reanimated";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useChatRoom } from "@/hooks/useChatRoom";
import { useLoadOlderMessages } from "@/hooks/useLoadOlderMessages";
import { useMessageEffects } from "@/hooks/useMessageEffects";
import { useMessageJump } from "@/hooks/useMessageJump";
import { haptics } from "@/lib/haptics";
import {
	formatDay,
	groupsWith,
	latestReadReceipts,
	sameDay,
} from "@/lib/message-format";
import { useTheme } from "@/lib/theme";
import Message, { type BubbleRect } from "./Message";
import TypingIndicator from "./TypingIndicator";

const EMPTY_IDS: string[] = [];
const AWAY_OFFSET = 400;
const legacyAndroidKeyboard =
	Platform.OS === "android" && Number(Platform.Version) < 30;
const ChatScrollSurface =
	Platform.OS === "android" && !legacyAndroidKeyboard
		? KeyboardGestureArea
		: View;
// Temporary and saved copies share a client id, so the cell survives the swap without re-animating.
const messageKey = (message: MessageFull) =>
	message.clientMessageId
		? `${message.senderId}:${message.clientMessageId}`
		: message.id;

/** "Aayush changed the theme to Ocean": a quiet line, not a bubble. */
function SystemNotice({ text }: { text: string }) {
	return (
		<View className="items-center px-8 py-2" accessibilityRole="text">
			<Text variant="caption" tone="muted" className="text-center">
				{text}
			</Text>
		</View>
	);
}

function DaySeparator({ date }: { date: Date }) {
	return (
		<View className="items-center pt-5 pb-2" accessibilityRole="header">
			<View className="rounded-full bg-raised px-3 py-1">
				<Text variant="meta" tone="muted">
					{formatDay(date)}
				</Text>
			</View>
		</View>
	);
}

type MessageListProps = {
	initialMessages: MessageFull[];
	senderId: string;
	chatId: string;
	initialHasMore: boolean;
	cursor: string | null | undefined;
	participantNames: Readonly<Record<string, string>>;
	participantPhotos: Readonly<Record<string, string | null>>;
	otherName: string;
	otherImage?: string | null;
	selectedMessageId?: string;
	onOpenActions: (message: MessageFull, rect: BubbleRect) => void;
	onOpenDrawing?: (messageId: string) => void;
};

const MessageList = ({
	initialMessages,
	senderId,
	chatId,
	initialHasMore,
	cursor,
	participantNames,
	participantPhotos,
	otherName,
	otherImage,
	selectedMessageId,
	onOpenActions,
	onOpenDrawing,
}: MessageListProps) => {
	const { colors } = useTheme();
	const listRef = useRef<FlatList<MessageFull>>(null);
	// 1. Seed the shared store on mount / chat switch, exactly like the web list.
	useLayoutEffect(() => {
		useChatStore.getState().setInitialMessages(chatId, initialMessages);
	}, [chatId, initialMessages]);

	// 2. Read messages straight from the store.
	const selectMessages = useMemo(() => {
		type Store = ReturnType<typeof useChatStore.getState>;
		let previousIds: string[] | undefined;
		let previousSource:
			| Store["messagesById"]
			| Store["hiddenMessageIds"]
			| undefined;
		let selected: MessageFull[] = [];
		return (state: Store) => {
			const ids = state.chatMessages[chatId] ?? EMPTY_IDS;
			const source = ids.length ? state.messagesById : state.hiddenMessageIds;
			// Typing, presence and drafts never change the timeline data.
			if (ids === previousIds && source === previousSource) return selected;
			previousIds = ids;
			previousSource = source;
			selected = ids.length
				? ids
						.map((id) => state.messagesById[id])
						.filter((message): message is MessageFull => Boolean(message))
				: initialMessages.filter(
						(message) => !state.hiddenMessageIds[message.id],
					);
			return selected;
		};
	}, [chatId, initialMessages]);
	const messages = useChatStore(useShallow(selectMessages));
	// Inverted list: newest first, so the conversation sits on the composer.
	const data = useMemo(() => [...messages].reverse(), [messages]);
	const readReceipts = useMemo(
		() => latestReadReceipts(data, senderId),
		[data, senderId],
	);

	useChatRoom(chatId, senderId, messages);
	useMessageEffects(senderId, data);
	const { loadMore, loadUntilMessage, hasMore, isLoading, loadFailed } =
		useLoadOlderMessages({
			chatId,
			initialNextCursor: cursor,
			initialHasMore,
		});

	const [openedAt] = useState(() => Date.now());
	const [entered] = useState(() => new Set(data.map(messageKey)));
	const offset = useRef(0);
	const {
		finding,
		jumping,
		highlightedId,
		onScrollToIndexFailed,
		onViewableItemsChanged,
	} = useMessageJump({
		chatId,
		messages: data,
		list: listRef,
		offset,
		loadUntilMessage,
	});
	const [away, setAway] = useState(false);
	const [missed, setMissed] = useState(0);
	const newest = data[0];
	const newestKey = newest ? messageKey(newest) : null;
	const newestSenderId = newest?.senderId;
	const previousNewest = useRef(newestKey);
	useEffect(() => {
		if (newestKey === previousNewest.current) return;
		previousNewest.current = newestKey;
		if (!newestKey || jumping) return;
		// Sending always brings the conversation back to the newest message; an incoming
		// one does too unless you've scrolled up to read history. Don't rely on
		// maintainVisibleContentPosition's autoscroll: it's unreliable on inverted
		// Android lists and leaves the new bubble just below the fold.
		if (newestSenderId === senderId || offset.current <= AWAY_OFFSET) {
			const follow = () => {
				listRef.current?.scrollToOffset({
					offset: 0,
					animated: offset.current > 0,
				});
			};
			// Once now, and again after the new row (and any media) has laid out.
			const frame = requestAnimationFrame(follow);
			const settle = setTimeout(follow, 180);
			return () => {
				cancelAnimationFrame(frame);
				clearTimeout(settle);
			};
		}
		setMissed((count) => count + 1);
	}, [jumping, newestKey, newestSenderId, senderId]);

	const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
		offset.current = event.nativeEvent.contentOffset.y;
		const isAway = offset.current > AWAY_OFFSET;
		if (isAway !== away) setAway(isAway);
		if (!isAway && missed) setMissed(0);
	};

	return (
		<ChatScrollSurface
			style={{ flex: 1 }}
			{...(ChatScrollSurface === KeyboardGestureArea && {
				interpolator: "linear" as const,
				textInputNativeID: `message-input:${chatId}`,
			})}
		>
			<FlatList
				ref={listRef}
				data={data}
				inverted
				keyExtractor={messageKey}
				onScroll={onScroll}
				scrollEventThrottle={32}
				keyboardDismissMode={legacyAndroidKeyboard ? "on-drag" : "interactive"}
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: 8,
					paddingBottom: 12,
				}}
				onEndReached={() => {
					if (hasMore && !isLoading && !jumping && !loadFailed) void loadMore();
				}}
				onEndReachedThreshold={0.4}
				maintainVisibleContentPosition={{
					minIndexForVisible: 1,
					autoscrollToTopThreshold: jumping ? undefined : 80,
				}}
				onScrollToIndexFailed={onScrollToIndexFailed}
				onViewableItemsChanged={onViewableItemsChanged}
				ListHeaderComponent={
					<TypingIndicator chatId={chatId} senderId={senderId} />
				}
				ListFooterComponent={
					isLoading || finding ? (
						<View className="flex-row items-center justify-center gap-2 py-4">
							<ActivityIndicator size="small" color={colors.muted} />
							<Text variant="caption" tone="muted">
								{finding ? "Finding message…" : "Loading older messages…"}
							</Text>
						</View>
					) : loadFailed ? (
						<View className="items-center gap-2 py-4">
							<Text variant="caption" tone="muted">
								Couldn’t load older messages.
							</Text>
							<Button label="Retry" compact onPress={() => void loadMore()} />
						</View>
					) : !hasMore && messages.length ? (
						<View className="items-center px-8 pt-10 pb-2">
							<Text variant="caption" tone="subtle" className="text-center">
								This is the start of your conversation with {otherName}.
							</Text>
						</View>
					) : undefined
				}
				ListEmptyComponent={
					<View className="flex-1 items-center justify-center px-10">
						<View className="mb-4 h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
							<Ionicons
								name="hand-left-outline"
								size={24}
								color={colors.accentInk}
							/>
						</View>
						<Text variant="heading" className="text-center">
							No messages yet
						</Text>
						<Text variant="caption" tone="muted" className="mt-1 text-center">
							Say hello to {otherName} below.
						</Text>
					</View>
				}
				renderItem={({ item, index }) => {
					const older = data[index + 1];
					const newer = data[index - 1];
					const readers = readReceipts.get(item.id);
					const key = messageKey(item);
					const fresh =
						index < 3 &&
						new Date(item.createdAt).getTime() >= openedAt &&
						!entered.has(key);
					if (fresh) entered.add(key);
					return (
						<View>
							{(older
								? !sameDay(older.createdAt, item.createdAt)
								: !hasMore) && <DaySeparator date={new Date(item.createdAt)} />}
							{item.messageType === "SYSTEM" ? (
								<SystemNotice text={item.content ?? ""} />
							) : (
								<Message
									showingInMenu={selectedMessageId === item.id}
									message={item}
									currentUserId={senderId}
									participantNames={participantNames}
									groupedWithOlder={groupsWith(older, item)}
									groupedWithNewer={groupsWith(item, newer)}
									highlighted={highlightedId === item.id}
									animateIn={fresh}
									onOpenActions={onOpenActions}
									onOpenDrawing={onOpenDrawing}
								/>
							)}
							{readers && (
								<View className="mt-1 flex-row justify-end gap-1 px-3">
									{readers.map((readerId) => {
										const name = participantNames[readerId] ?? otherName;
										return (
											<Animated.View
												key={readerId}
												entering={FadeIn.duration(160)}
												accessible
												accessibilityRole="image"
												accessibilityLabel={`Seen by ${name}`}
											>
												<Avatar
													name={name}
													image={participantPhotos[readerId] ?? otherImage}
													size="receipt"
												/>
											</Animated.View>
										);
									})}
								</View>
							)}
						</View>
					);
				}}
			/>
			{away && (
				<Animated.View
					entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={ZoomOut.duration(140)}
					style={{ position: "absolute", right: 16, bottom: 14 }}
				>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							missed
								? `Jump to newest, ${missed} new ${missed === 1 ? "message" : "messages"}`
								: "Jump to newest message"
						}
						onPress={() => {
							haptics.tap();
							listRef.current?.scrollToOffset({ offset: 0, animated: true });
						}}
						className="h-11 flex-row items-center gap-1.5 rounded-full border border-border bg-surface px-3"
						style={{
							shadowColor: "#000",
							shadowOpacity: 0.15,
							shadowRadius: 12,
							shadowOffset: { width: 0, height: 4 },
							elevation: 6,
						}}
					>
						{missed > 0 && (
							<Text variant="label" tone="accent">
								{missed} new
							</Text>
						)}
						<Ionicons name="arrow-down" size={18} color={colors.foreground} />
					</Pressable>
				</Animated.View>
			)}
		</ChatScrollSurface>
	);
};

export default memo(MessageList);
