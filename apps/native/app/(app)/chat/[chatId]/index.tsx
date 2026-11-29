import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatHeader from "@/components/chat/ChatHeader";
import ChatItemMenu from "@/components/chat/ChatItemMenu";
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
import { deserializeMessage } from "@/lib/deserialize-message";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";

/** Grows with the keyboard so the list and composer ride on top of it, frame for frame. */
function KeyboardSpacer() {
	const insets = useSafeAreaInsets();
	const { height } = useReanimatedKeyboardAnimation();
	const style = useAnimatedStyle(() => ({
		height: Math.max(Math.abs(height.value), insets.bottom),
	}));
	return <Animated.View style={style} />;
}

export default function ChatScreen() {
	const { chatId } = useLocalSearchParams<{ chatId: string }>();
	const { colors } = useTheme();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const listChat = useChatStore((state) =>
		state.chats.find((chat) => chat.id === chatId),
	);
	const { preferences, update: updatePreference } = useChatPreferences(userId);
	const [optionsOpen, setOptionsOpen] = useState(false);
	const [actionTarget, setActionTarget] = useState<{
		message: MessageFull;
		rect: BubbleRect;
	} | null>(null);
	const chat = trpc.chat.getChatById.useQuery({ chatId }, { retry: 1 });
	// The first page seeds the shared store once; realtime and resync keep it current after that.
	const firstPage = trpc.message.getMessagesByChatId.useQuery(
		{ chatId },
		{ staleTime: Number.POSITIVE_INFINITY, refetchOnWindowFocus: false },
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
	const name =
		otherParticipant?.user.name ??
		listChat?.name ??
		(chat.data ? (session?.user.name ?? "") : "");
	const image = otherParticipant?.user.image ?? listChat?.image ?? null;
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

	if (chat.error?.data?.code === "NOT_FOUND")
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
	const ready = chat.data && firstPage.data && sender;
	return (
		<View className="flex-1 bg-background">
			<ChatHeader
				chatId={chatId}
				senderId={sender?.id ?? null}
				name={name || "Conversation"}
				image={image}
				onSearch={
					ready
						? () =>
								router.push({
									pathname: "/chat/[chatId]/search",
									params: { chatId },
								})
						: undefined
				}
				onOptions={listChat ? () => setOptionsOpen(true) : undefined}
			/>
			{ready ? (
				<MessageList
					key={`messages:${chatId}`}
					initialMessages={initialMessages}
					senderId={sender.id}
					chatId={chatId}
					initialHasMore={firstPage.data.hasMore}
					cursor={firstPage.data.nextCursor}
					participantNames={participantNames}
					otherName={name || "yourself"}
					onOpenActions={(message, rect) => setActionTarget({ message, rect })}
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
			{ready && (
				<MessageComposer
					key={`composer:${chatId}`}
					chatId={chatId}
					senderId={sender.id}
					initialBlocked={chat.data.isBlocked}
				/>
			)}
			<KeyboardSpacer />
			{sender && (
				<MessageActions
					target={actionTarget}
					currentUserId={sender.id}
					participantNames={participantNames}
					onClose={() => setActionTarget(null)}
				/>
			)}
			{listChat && (
				<ChatItemMenu
					chat={listChat}
					label={name}
					preference={preferences[chatId]}
					onUpdate={(change) => updatePreference(chatId, change)}
					visible={optionsOpen}
					onClose={() => setOptionsOpen(false)}
					leaveOnRemove
				/>
			)}
		</View>
	);
}
