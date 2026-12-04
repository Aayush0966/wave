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
import ChatItemMenu from "@/components/chat/ChatItemMenu";
import ConversationSettings from "@/components/chat/ConversationSettings";
import ConversationWallpaper from "@/components/chat/ConversationWallpaper";
import LiveLocationSheet from "@/components/chat/LiveLocationSheet";
import type { BubbleRect } from "@/components/chat/Message";
import MessageActions from "@/components/chat/MessageActions";
import MessageComposer from "@/components/chat/MessageComposer";
import MessageList from "@/components/chat/MessageList";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { activeChat } from "@/lib/active-chat";
import { authClient } from "@/lib/auth-client";
import { startVoiceCall, voiceCallsSupported } from "@/lib/call-client";
import { ChatThemeContext } from "@/lib/chat-appearance";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { deserializeMessage } from "@/lib/deserialize-message";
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
	const [locationOpen, setLocationOpen] = useState(false);
	const [optionsOpen, setOptionsOpen] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [actionTarget, setActionTarget] = useState<{
		message: MessageFull;
		rect: BubbleRect;
	} | null>(null);
	const [revealedMessageId, setRevealedMessageId] = useState<string | null>(
		null,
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
	const name =
		otherParticipant?.user.name ??
		listChat?.name ??
		(chat.data ? (session?.user.name ?? "") : "");
	const image = listChat
		? listChat.image
		: (otherParticipant?.user.image ?? null);
	const participantNames = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.user.name,
				]),
			),
		[chat.data],
	);
	const participantPhotos = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.user.id === listChat?.otherUserId
						? image
						: participant.user.image,
				]),
			),
		[chat.data, image, listChat?.otherUserId],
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
					name={name || "Conversation"}
					image={image}
					onCall={
						voiceCallsSupported &&
						otherParticipant &&
						sender &&
						chat.data?.chatParticipants.length === 2 &&
						!menuChat?.isBlocked
							? () =>
									void startVoiceCall(chatId, {
										id: otherParticipant.user.id,
										name,
										image,
									})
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
					onSearch={
						ready
							? () =>
									router.push({
										pathname: "/chat/[chatId]/search",
										params: { chatId },
									})
							: undefined
					}
					onLocation={
						Platform.OS !== "web" && otherParticipant && !menuChat?.isBlocked
							? () => setLocationOpen(true)
							: undefined
					}
					onOptions={menuChat ? () => setOptionsOpen(true) : undefined}
				/>
				<View className="flex-1">
					<ConversationWallpaper
						wallpaper={preference?.wallpaper ?? "plain"}
						animate
					/>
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
							selectedMessageId={
								actionTarget && actionTarget.message.id !== revealedMessageId
									? actionTarget.message.id
									: undefined
							}
							onOpenActions={(message, rect) => {
								setRevealedMessageId(null);
								setActionTarget({ message, rect });
							}}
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
						quickEmoji={preference?.quickEmoji ?? "👍"}
					/>
				)}
				<KeyboardSpacer />
				<ConversationSettings
					visible={settingsOpen}
					name={name || "Conversation"}
					image={image}
					preference={preference}
					onUpdate={(change) => updatePreference(chatId, change)}
					onClose={() => setSettingsOpen(false)}
				/>
				{locationOpen && !menuChat?.isBlocked && (
					<LiveLocationSheet
						userId={userId}
						chatId={chatId}
						name={name}
						onClose={() => setLocationOpen(false)}
					/>
				)}
				{sender && (
					<MessageActions
						target={actionTarget}
						currentUserId={sender.id}
						participantNames={participantNames}
						onRevealMessage={() =>
							setRevealedMessageId(actionTarget?.message.id ?? null)
						}
						onClose={() => {
							setRevealedMessageId(null);
							setActionTarget(null);
						}}
					/>
				)}
				{menuChat && (
					<ChatItemMenu
						chat={menuChat}
						label={name}
						preference={preference}
						onUpdate={(change) => updatePreference(chatId, change)}
						visible={optionsOpen}
						onClose={() => setOptionsOpen(false)}
						leaveOnRemove
					/>
				)}
			</View>
		</ChatThemeContext.Provider>
	);
}
