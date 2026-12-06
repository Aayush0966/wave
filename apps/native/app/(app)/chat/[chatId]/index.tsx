import type { MessageFull } from "@wave/db";
import { resolveChatSummary, useChatStore } from "@wave/state";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Keyboard, Platform, View } from "react-native";
import {
	type NativeEvent,
	useGenericKeyboardHandler,
} from "react-native-keyboard-controller";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatHeader from "@/components/chat/ChatHeader";
import ConversationSettings from "@/components/chat/ConversationSettings";
import ConversationWallpaper from "@/components/chat/ConversationWallpaper";
import LiveLocationSheet, {
	type LocationMode,
} from "@/components/chat/LiveLocationSheet";
import type { BubbleRect } from "@/components/chat/Message";
import MessageActions from "@/components/chat/MessageActions";
import MessageComposer from "@/components/chat/MessageComposer";
import MessageInfoSheet from "@/components/chat/MessageInfoSheet";
import MessageList from "@/components/chat/MessageList";
import MomentsSheet from "@/components/chat/MomentsSheet";
import NicknameSheet from "@/components/chat/NicknameSheet";
import { MomentsStrip, PinnedBar } from "@/components/chat/RoomBanners";
import { ScheduledList } from "@/components/chat/ScheduleSheet";
import EffectOverlay from "@/components/effects/EffectOverlay";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { activeChat } from "@/lib/active-chat";
import { authClient } from "@/lib/auth-client";
import { callsSupported, startCall } from "@/lib/call-client";
import { ChatThemeContext } from "@/lib/chat-appearance";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { deserializeMessage } from "@/lib/deserialize-message";
import { pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";

/** Grows with the keyboard so the list and composer ride on top of it, frame for frame. */
function KeyboardSpacer() {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const height = useSharedValue(0);
	const progress = useSharedValue(0);
	const followKeyboard = (event: NativeEvent) => {
		"worklet";
		if (!Number.isFinite(event.height) || !Number.isFinite(event.progress))
			return;
		height.value = event.height;
		progress.value = Math.max(0, Math.min(1, event.progress));
	};
	// Track movement frames on both platforms, including the interactive dismissal.
	useGenericKeyboardHandler(
		{
			onMove: followKeyboard,
			onInteractive: followKeyboard,
			onEnd: followKeyboard,
		},
		[height, progress],
	);
	const bottomInset = insets.bottom;
	const style = useAnimatedStyle(() => ({
		height: height.value + bottomInset * (1 - progress.value),
	}));
	return <Animated.View style={[{ backgroundColor: colors.surface }, style]} />;
}

export default function ChatScreen() {
	const { chatId } = useLocalSearchParams<{ chatId: string }>();
	const { colors } = useTheme();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const listChat = useChatStore((state) =>
		state.chats.find((chat) => chat.id === chatId),
	);
	const hasLocalMessages = useChatStore(
		(state) => !!state.chatMessages[chatId]?.length,
	);
	const { preferences, update: updatePreference } = useChatPreferences(userId);
	const preference = preferences[chatId];
	const [locationMode, setLocationMode] = useState<LocationMode | null>(null);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [sheet, setSheet] = useState<
		"moments" | "nickname" | "scheduled" | null
	>(null);
	const [info, setInfo] = useState<{
		message: MessageFull;
		open: boolean;
	} | null>(null);
	const [actionTarget, setActionTarget] = useState<{
		message: MessageFull;
		rect: BubbleRect;
	} | null>(null);
	const [revealedMessageId, setRevealedMessageId] = useState<string | null>(
		null,
	);
	const openMessageActions = useCallback(
		(message: MessageFull, rect: BubbleRect) => {
			setRevealedMessageId(null);
			setActionTarget({ message, rect });
		},
		[],
	);
	const chat = trpc.chat.getChatById.useQuery(
		{ chatId },
		{ ...chatRoomCache, retry: 1 },
	);
	// Use the same key and freshness window as the inbox prefetch.
	const firstPage = trpc.message.getMessagesByChatId.useQuery(
		{ chatId },
		chatRoomCache,
	);
	const initialMessages = useMemo(
		() => firstPage.data?.messages.map(deserializeMessage) ?? [],
		[firstPage.data],
	);

	useFocusEffect(
		useCallback(() => {
			activeChat.set(chatId);
			return () => activeChat.set(null);
		}, [chatId]),
	);

	const otherParticipant = chat.data?.chatParticipants.find(
		(participant) => participant.user.id !== userId,
	);
	const sender = chat.data?.chatParticipants.find(
		(participant) => participant.user.id === userId,
	);
	const senderId = sender?.id ?? listChat?.participantId;
	const realName = otherParticipant?.user.name ?? null;
	const name =
		otherParticipant?.nickname ??
		otherParticipant?.user.name ??
		listChat?.name ??
		(chat.data ? (session?.user.name ?? "") : "");
	const image = otherParticipant?.user.image ?? listChat?.image ?? null;
	const participantNames = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.nickname ?? participant.user.name,
				]),
			),
		[chat.data],
	);
	const participantPhotos = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.user.id === otherParticipant?.user.id
						? image
						: (participant.user.image ??
							(participant.user.id === userId
								? (session?.user.image ?? null)
								: null)),
				]),
			),
		[chat.data, image, otherParticipant?.user.id, session?.user.image, userId],
	);
	const menuChat = useMemo(
		() =>
			resolveChatSummary(
				listChat,
				chat.data && sender
					? {
							id: chat.data.id,
							participantId: sender.id,
							otherUserId: otherParticipant?.user.id ?? null,
							isBlocked: chat.data.isBlocked,
							blockedByMe: chat.data.blockedByMe,
							title: chat.data.title ?? "",
							image,
							name: name || null,
						}
					: null,
			),
		[listChat, chat.data, sender, otherParticipant, image, name],
	);

	const chatUnavailable = [chat.error, firstPage.error].some((error) =>
		["NOT_FOUND", "FORBIDDEN", "UNAUTHORIZED"].some(
			(code) => code === error?.data?.code,
		),
	);
	if (chatUnavailable)
		return (
			<View className="flex-1 bg-background">
				<ChatHeader chatId={chatId} senderId={null} name="" image={null} />
				<EmptyState
					icon="chatbubble-outline"
					title="Conversation not found"
					description="It may have been removed, or you're no longer part of it."
				>
					<Button label="Back to chats" compact onPress={() => router.back()} />
				</EmptyState>
			</View>
		);

	const failed = chat.isError || firstPage.isError;
	const ready = firstPage.data && senderId;
	return (
		<ChatThemeContext.Provider value={preference?.theme ?? "wave"}>
			<View className="flex-1 bg-background">
				<ChatHeader
					chatId={chatId}
					senderId={senderId ?? null}
					peerUserId={otherParticipant?.user.id}
					name={name || "Conversation"}
					image={image}
					onCall={
						callsSupported &&
						otherParticipant &&
						sender &&
						chat.data?.chatParticipants.length === 2 &&
						!menuChat?.isBlocked
							? (kind) =>
									void startCall(
										chatId,
										{ id: otherParticipant.user.id, name, image },
										kind,
									)
							: undefined
					}
					onSettings={
						senderId
							? () => {
									Keyboard.dismiss();
									setSettingsOpen(true);
								}
							: undefined
					}
				/>
				{ready && <PinnedBar chatId={chatId} />}
				<View className="flex-1">
					<ConversationWallpaper
						wallpaper={preference?.wallpaper ?? "plain"}
						image={preference?.wallpaperImage}
						dim={preference?.wallpaperDim}
						animate
					/>
					{ready && otherParticipant && (
						<MomentsStrip
							chatId={chatId}
							onOpen={() => {
								Keyboard.dismiss();
								setSheet("moments");
							}}
						/>
					)}
					{senderId && (firstPage.data || hasLocalMessages) ? (
						<MessageList
							key={`messages:${chatId}`}
							initialMessages={initialMessages}
							senderId={senderId}
							chatId={chatId}
							initialHasMore={firstPage.data?.hasMore ?? false}
							cursor={firstPage.data?.nextCursor}
							participantNames={participantNames}
							participantPhotos={participantPhotos}
							otherName={name || "yourself"}
							otherImage={image}
							selectedMessageId={
								actionTarget && actionTarget.message.id !== revealedMessageId
									? actionTarget.message.id
									: undefined
							}
							onOpenActions={openMessageActions}
						/>
					) : failed ? (
						<EmptyState
							icon="cloud-offline-outline"
							title="Couldn't load this conversation"
							description="Check your connection, then try again."
						>
							<Button
								label="Try again"
								compact
								pending={chat.isFetching || firstPage.isFetching}
								onPress={() => {
									void chat.refetch();
									void firstPage.refetch();
								}}
							/>
						</EmptyState>
					) : (
						<View
							accessibilityRole="progressbar"
							className="flex-1 items-center justify-center gap-3"
						>
							<ActivityIndicator color={colors.accent} />
							<Text variant="caption" tone="muted">
								Loading conversation…
							</Text>
						</View>
					)}
				</View>
				{sender && chat.data && (
					<MessageComposer
						key={`composer:${chatId}`}
						chatId={chatId}
						senderId={sender.id}
						initialBlocked={chat.data.isBlocked}
						quickEmoji={
							preference?.hideQuickEmoji
								? null
								: (preference?.quickEmoji ?? "👍")
						}
						sendOnEnter={preference?.sendOnEnter}
					/>
				)}
				<KeyboardSpacer />
				<ConversationSettings
					visible={settingsOpen}
					name={name || "Conversation"}
					image={image}
					preference={preference}
					chat={menuChat}
					onSearch={
						ready
							? () =>
									pushOnce(`search:${chatId}`, () =>
										router.push({
											pathname: "/chat/[chatId]/search",
											params: { chatId },
										}),
									)
							: undefined
					}
					onLocation={
						Platform.OS !== "web" &&
						otherParticipant &&
						chat.data?.chatParticipants.length === 2 &&
						!menuChat?.isBlocked
							? setLocationMode
							: undefined
					}
					onUpdate={(change) => updatePreference(chatId, change)}
					onClose={() => setSettingsOpen(false)}
					peerUserId={otherParticipant?.user.id}
					nickname={otherParticipant?.nickname ?? null}
					onNickname={otherParticipant ? () => setSheet("nickname") : undefined}
					onMoments={otherParticipant ? () => setSheet("moments") : undefined}
					onScheduled={ready ? () => setSheet("scheduled") : undefined}
				/>
				<MomentsSheet
					chatId={chatId}
					visible={sheet === "moments"}
					onClose={() => setSheet(null)}
				/>
				<ScheduledList
					chatId={chatId}
					visible={sheet === "scheduled"}
					onClose={() => setSheet(null)}
				/>
				{otherParticipant && (
					<NicknameSheet
						key={otherParticipant.nickname ?? ""}
						visible={sheet === "nickname"}
						chatId={chatId}
						userId={otherParticipant.user.id}
						realName={realName ?? "them"}
						nickname={otherParticipant.nickname ?? null}
						onClose={() => setSheet(null)}
					/>
				)}
				{sender && (
					<MessageInfoSheet
						message={info?.message ?? null}
						visible={!!info?.open}
						currentUserId={sender.id}
						participantNames={participantNames}
						onClose={() =>
							setInfo((current) => current && { ...current, open: false })
						}
						onClosed={() => setInfo(null)}
					/>
				)}
				{locationMode && !menuChat?.isBlocked && (
					<LiveLocationSheet
						userId={userId}
						chatId={chatId}
						ownUser={{
							name: session?.user.name ?? "You",
							image: session?.user.image ?? null,
						}}
						peerUser={{
							name: name || "Friend",
							image,
						}}
						mode={locationMode}
						onClose={() => setLocationMode(null)}
					/>
				)}
				<EffectOverlay />
				{sender && (
					<MessageActions
						target={actionTarget}
						currentUserId={sender.id}
						participantNames={participantNames}
						onRevealMessage={() =>
							setRevealedMessageId(actionTarget?.message.id ?? null)
						}
						onInfo={(message) => {
							Keyboard.dismiss();
							setInfo({ message, open: true });
						}}
						onClose={() => {
							setRevealedMessageId(null);
							setActionTarget(null);
						}}
					/>
				)}
			</View>
		</ChatThemeContext.Provider>
	);
}
