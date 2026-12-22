import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { useChatStore, useShallow } from "@wave/state";
import {
	memo,
	useCallback,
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
import { apiClient } from "@/lib/api-client";
import { deserializeMessage } from "@/lib/deserialize-message";
import { haptics } from "@/lib/haptics";
import {
	formatDay,
	groupsWith,
	latestReadReceipts,
	sameDay,
} from "@/lib/message-format";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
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
	const { landscape } = useTheme();
	return (
		<View className="items-center pt-5 pb-2" accessibilityRole="header">
			<View
				className={landscape ? "px-3 py-1" : "rounded-full bg-raised px-3 py-1"}
			>
				<Text variant="meta" tone="muted">
					{formatDay(date)}
				</Text>
			</View>
		</View>
	);
}

type History = {
	target: string;
	ids: string[];
	hasOlder: boolean;
	hasNewer: boolean;
};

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
}: MessageListProps) => {
	const { colors, landscape } = useTheme();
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
	const [history, setHistory] = useState<History | null>(null);
	const [paging, setPaging] = useState<"older" | "newer" | null>(null);
	const historyRequest = useRef<AbortController | null>(null);
	useEffect(() => () => historyRequest.current?.abort(), []);
	const historyMessages = useChatStore(
		useShallow(
			(state) =>
				history?.ids.flatMap((id) => {
					const message = state.messagesById[id];
					return message && !state.hiddenMessageIds[id] ? [message] : [];
				}) ?? [],
		),
	);
	const loadMessage = useCallback(
		async (messageId: string, signal: AbortSignal) => {
			historyRequest.current?.abort();
			setPaging(null);
			const page = await apiClient.message.context.query(
				{ chatId, messageId },
				{ signal },
			);
			if (
				!page ||
				signal.aborted ||
				useChatStore.getState().hiddenMessageIds[messageId]
			)
				return false;
			useChatStore
				.getState()
				.cacheMessages(page.messages.map(deserializeMessage));
			setHistory({
				target: messageId,
				ids: page.messages.map((message) => message.id),
				hasOlder: page.hasOlder,
				hasNewer: page.hasNewer,
			});
			return true;
		},
		[chatId],
	);

	const pageHistory = async (direction: "older" | "newer") => {
		if (!history || paging || jumping) return;
		const messageId =
			direction === "older" ? history.ids[0] : history.ids.at(-1);
		if (!messageId) return;
		const controller = new AbortController();
		historyRequest.current = controller;
		setPaging(direction);
		try {
			const page = await apiClient.message.context.query(
				{ chatId, messageId, direction },
				{ signal: controller.signal },
			);
			if (controller.signal.aborted) return;
			if (!page) throw new Error("Missing history");
			useChatStore
				.getState()
				.cacheMessages(page.messages.map(deserializeMessage));
			const ids = page.messages.map((message) => message.id);
			setHistory({
				...history,
				ids:
					direction === "older"
						? [...ids, ...history.ids]
						: [...history.ids, ...ids],
				hasOlder: direction === "older" ? page.hasOlder : history.hasOlder,
				hasNewer: direction === "newer" ? page.hasNewer : history.hasNewer,
			});
		} catch {
			if (!controller.signal.aborted)
				toast.error("Couldn’t load more messages.");
		} finally {
			if (!controller.signal.aborted) setPaging(null);
		}
	};
	const showing = history ? historyMessages : messages;
	// Inverted list: newest first, so the conversation sits on the composer.
	const data = useMemo(() => [...showing].reverse(), [showing]);
	const readReceipts = useMemo(
		() => latestReadReceipts(data, senderId),
		[data, senderId],
	);

	useChatRoom(chatId, senderId, messages);
	const liveData = useMemo(() => [...messages].reverse(), [messages]);
	useMessageEffects(senderId, liveData);
	const { loadMore, hasMore, isLoading, loadFailed } = useLoadOlderMessages({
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
		loadMessage,
	});
	const [away, setAway] = useState(false);
	const [missed, setMissed] = useState(0);
	const newest = liveData[0];
	const newestKey = newest ? messageKey(newest) : null;
	const newestSenderId = newest?.senderId;
	const previousNewest = useRef(newestKey);
	useEffect(() => {
		if (newestKey === previousNewest.current) return;
		previousNewest.current = newestKey;
		if (!newestKey || jumping || history) return;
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
	}, [history, jumping, newestKey, newestSenderId, senderId]);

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
			{history && (
				<View className="flex-row items-center justify-between gap-2 border-border border-b px-4 py-1">
					<Text variant="caption" tone="muted">
						Viewing earlier messages
					</Text>
					<Button
						label="Back to latest"
						compact
						variant="ghost"
						disabled={jumping}
						onPress={() => {
							historyRequest.current?.abort();
							setPaging(null);
							setHistory(null);
							setAway(false);
							setMissed(0);
							offset.current = 0;
						}}
					/>
				</View>
			)}
			<FlatList
				key={history?.target ?? "latest"}
				initialNumToRender={history ? 21 : undefined}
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
					paddingTop: landscape ? 80 : 8,
					paddingBottom: 12,
				}}
				onEndReached={() => {
					if (!history && hasMore && !isLoading && !jumping && !loadFailed)
						void loadMore();
				}}
				onEndReachedThreshold={0.4}
				maintainVisibleContentPosition={{
					minIndexForVisible: 1,
					autoscrollToTopThreshold: jumping ? undefined : 80,
				}}
				onScrollToIndexFailed={onScrollToIndexFailed}
				onViewableItemsChanged={onViewableItemsChanged}
				ListHeaderComponent={
					history ? (
						history.hasNewer ? (
							<Button
								label="Load newer messages"
								compact
								variant="ghost"
								disabled={!!paging || jumping}
								pending={paging === "newer"}
								onPress={() => void pageHistory("newer")}
							/>
						) : undefined
					) : (
						<TypingIndicator chatId={chatId} senderId={senderId} />
					)
				}
				ListFooterComponent={
					(isLoading && !history) || finding ? (
						<View className="flex-row items-center justify-center gap-2 py-4">
							<ActivityIndicator size="small" color={colors.muted} />
							<Text variant="caption" tone="muted">
								{finding ? "Finding message…" : "Loading older messages…"}
							</Text>
						</View>
					) : history?.hasOlder ? (
						<Button
							label="Load older messages"
							compact
							variant="ghost"
							disabled={!!paging || jumping}
							pending={paging === "older"}
							onPress={() => void pageHistory("older")}
						/>
					) : !history && loadFailed ? (
						<View className="items-center gap-2 py-4">
							<Text variant="caption" tone="muted">
								Couldn’t load older messages.
							</Text>
							<Button label="Retry" compact onPress={() => void loadMore()} />
						</View>
					) : !(history ? history.hasOlder : hasMore) && data.length ? (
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
						!history &&
						index < 3 &&
						new Date(item.createdAt).getTime() >= openedAt &&
						!entered.has(key);
					if (fresh) entered.add(key);
					return (
						<View>
							{(older
								? !sameDay(older.createdAt, item.createdAt)
								: !(history ? history.hasOlder : hasMore)) && (
								<DaySeparator date={new Date(item.createdAt)} />
							)}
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
			{away && !history && (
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
