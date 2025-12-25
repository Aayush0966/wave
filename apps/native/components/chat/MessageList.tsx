import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	Pressable,
	View,
} from "react-native";
import Animated, { Easing, ZoomIn, ZoomOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useChatRoom } from "@/hooks/useChatRoom";
import { useLoadOlderMessages } from "@/hooks/useLoadOlderMessages";
import { haptics } from "@/lib/haptics";
import { formatDay, groupsWith, sameDay } from "@/lib/message-format";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import Message, { type BubbleRect } from "./Message";
import TypingIndicator from "./TypingIndicator";

const EMPTY_IDS: string[] = [];
const AWAY_OFFSET = 400;
// Temporary and saved copies share a client id, so the cell survives the swap without re-animating.
const messageKey = (message: MessageFull) =>
	message.clientMessageId
		? `${message.senderId}:${message.clientMessageId}`
		: message.id;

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
	otherName: string;
	selectedMessageId?: string;
	onOpenActions: (message: MessageFull, rect: BubbleRect) => void;
};

const MessageList = ({
	initialMessages,
	senderId,
	chatId,
	initialHasMore,
	cursor,
	participantNames,
	otherName,
	selectedMessageId,
	onOpenActions,
}: MessageListProps) => {
	const { colors } = useTheme();
	const listRef = useRef<FlatList<MessageFull>>(null);
	// 1. Seed the shared store on mount / chat switch, exactly like the web list.
	useLayoutEffect(() => {
		useChatStore.getState().setInitialMessages(chatId, initialMessages);
	}, [chatId, initialMessages]);

	// 2. Read messages straight from the store.
	const messageIds = useChatStore(
		(state) => state.chatMessages[chatId] ?? EMPTY_IDS,
	);
	const messagesById = useChatStore((state) => state.messagesById);
	const messages = useMemo(
		() =>
			messageIds
				.map((id) => messagesById[id])
				.filter((message): message is MessageFull => Boolean(message)),
		[messageIds, messagesById],
	);
	// Inverted list: newest first, so the conversation sits on the composer.
	const data = useMemo(() => [...messages].reverse(), [messages]);

	useChatRoom(chatId, senderId, messages);
	const { loadMore, loadUntilMessage, hasMore, isLoading } =
		useLoadOlderMessages({
			chatId,
			initialNextCursor: cursor,
			initialHasMore,
		});

	const [openedAt] = useState(() => Date.now());
	const entered = useRef(new Set<string>());
	const offset = useRef(0);
	const [away, setAway] = useState(false);
	const [missed, setMissed] = useState(0);
	const newest = data[0];
	const newestKey = newest ? messageKey(newest) : null;
	const previousNewest = useRef(newestKey);
	useEffect(() => {
		if (newestKey === previousNewest.current) return;
		previousNewest.current = newestKey;
		if (!newest) return;
		if (newest.senderId === senderId) {
			// Sending always brings the conversation back to the newest message.
			listRef.current?.scrollToOffset({ offset: 0, animated: true });
		} else if (offset.current > AWAY_OFFSET) setMissed((count) => count + 1);
	}, [newestKey, newest, senderId]);

	const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
		offset.current = event.nativeEvent.contentOffset.y;
		const isAway = offset.current > AWAY_OFFSET;
		if (isAway !== away) setAway(isAway);
		if (!isAway && missed) setMissed(0);
	};

	// Jump to a search result or a quoted message, paging history in until it is loaded.
	const focusRequest = useChatStore((state) =>
		state.messageFocus?.chatId === chatId ? state.messageFocus : null,
	);
	const [highlightedId, setHighlightedId] = useState<string | null>(null);
	const [finding, setFinding] = useState(false);
	const dataRef = useRef(data);
	dataRef.current = data;
	useEffect(() => {
		if (!focusRequest) return;
		let cancelled = false;
		setFinding(
			!useChatStore
				.getState()
				.chatMessages[chatId]?.includes(focusRequest.messageId),
		);
		void loadUntilMessage(focusRequest.messageId).then((found) => {
			if (cancelled) return;
			setFinding(false);
			if (!found) {
				toast.error(
					"This message is no longer available. Try searching again.",
				);
				return;
			}
			// Wait a frame so newly loaded history is laid out before scrolling.
			requestAnimationFrame(() => {
				const index = dataRef.current.findIndex(
					(item) => item.id === focusRequest.messageId,
				);
				if (index < 0) return;
				listRef.current?.scrollToIndex({
					index,
					animated: true,
					viewPosition: 0.5,
				});
				setHighlightedId(focusRequest.messageId);
			});
		});
		return () => {
			cancelled = true;
		};
	}, [focusRequest, loadUntilMessage, chatId]);
	useEffect(() => {
		if (!highlightedId) return;
		const timer = setTimeout(() => setHighlightedId(null), 2600);
		return () => clearTimeout(timer);
	}, [highlightedId]);

	return (
		<View className="flex-1">
			<FlatList
				ref={listRef}
				data={data}
				inverted
				keyExtractor={messageKey}
				onScroll={onScroll}
				scrollEventThrottle={32}
				keyboardDismissMode="interactive"
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: 8,
					paddingBottom: 12,
				}}
				onEndReached={() => {
					if (hasMore && !isLoading) void loadMore();
				}}
				onEndReachedThreshold={0.4}
				maintainVisibleContentPosition={{
					minIndexForVisible: 1,
					autoscrollToTopThreshold: 80,
				}}
				onScrollToIndexFailed={(info) => {
					listRef.current?.scrollToOffset({
						offset: info.averageItemLength * info.index,
						animated: false,
					});
					setTimeout(
						() =>
							listRef.current?.scrollToIndex({
								index: info.index,
								animated: true,
								viewPosition: 0.5,
							}),
						120,
					);
				}}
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
					const key = messageKey(item);
					const fresh =
						index < 3 &&
						new Date(item.createdAt).getTime() > openedAt - 1000 &&
						!entered.current.has(key);
					if (fresh) entered.current.add(key);
					return (
						<View>
							{(older
								? !sameDay(older.createdAt, item.createdAt)
								: !hasMore) && <DaySeparator date={new Date(item.createdAt)} />}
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
							/>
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
		</View>
	);
};

export default MessageList;
