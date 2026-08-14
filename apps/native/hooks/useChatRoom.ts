import NetInfo from "@react-native-community/netinfo";
import type { MessageFull } from "@wave/db";
import { useChatStore, useSharedChatRoom } from "@wave/state";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { deserializeMessage } from "@/lib/deserialize-message";
import { pusherClient } from "@/lib/pusher-client";
import { trpc } from "@/lib/trpc-client";

/** Foregrounding the app or regaining a connection triggers a catch-up sync. */
const subscribeToForeground = (onForeground: () => void) => {
	const appState = AppState.addEventListener("change", (state) => {
		if (state === "active") onForeground();
	});
	let wasConnected = true;
	const network = NetInfo.addEventListener((state) => {
		const connected = !!state.isConnected;
		if (connected && !wasConnected) onForeground();
		wasConnected = connected;
	});
	return () => {
		appState.remove();
		network();
	};
};

export function useChatRoom(
	chatId: string,
	senderId: string,
	messages: MessageFull[],
) {
	const screenFocused = useIsFocused();
	const [appActive, setAppActive] = useState(
		AppState.currentState === "active",
	);
	const markSeen = trpc.message.createManyMessageSeen.useMutation({
		retry: 2,
		retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
	});
	const utils = trpc.useUtils();
	const active = useRef(true);
	useEffect(() => {
		active.current = true;
		const subscription = AppState.addEventListener("change", (state) =>
			setAppActive(state === "active"),
		);
		return () => {
			active.current = false;
			subscription.remove();
		};
	}, []);
	useSharedChatRoom({
		chatId,
		senderId,
		messages,
		isFocused: screenFocused && appActive,
		pusherClient,
		subscribeToForeground,
		onRoomChanged: (change) => {
			if (change === "pins") void utils.message.getPins.invalidate({ chatId });
			else if (change === "moments")
				void utils.moment.list.invalidate({ chatId });
			else if (change === "location") {
				void utils.location.status.invalidate({ chatId });
				void utils.location.today.invalidate({ chatId });
			} else if (change === "appearance")
				void utils.chat.getChatById.invalidate({ chatId });
			else if (change === "drawing")
				void utils.play.drawing.invalidate({ chatId });
			else void utils.location.places.invalidate({ chatId });
		},
		onMarkAsSeen: async (messageIds) => {
			const seen = await markSeen.mutateAsync({ chatId, messageIds });
			if (!active.current) return;
			useChatStore
				.getState()
				.markAllMessagesAsSeen(
					seen.map((item) => ({ ...item, seenAt: new Date(item.seenAt) })),
				);
			useChatStore.getState().resetUnreadCount(chatId);
		},
		onResync: async () => {
			const state = useChatStore.getState();
			let oldest = Number.POSITIVE_INFINITY;
			for (const id of state.chatMessages[chatId] ?? []) {
				const message = state.messagesById[id];
				if (message && !id.startsWith("temp-"))
					oldest = Math.min(oldest, new Date(message.createdAt).getTime());
			}
			const since = new Date(
				Number.isFinite(oldest) ? oldest : 0,
			).toISOString();
			let cursor: string | undefined;
			do {
				const page = await utils.message.sync.fetch({ chatId, since, cursor });
				if (!active.current) return;
				useChatStore
					.getState()
					.mergeMessages(
						chatId,
						page.messages.map(deserializeMessage),
						senderId,
					);
				cursor = page.nextCursor ?? undefined;
			} while (cursor);
		},
	});
}
