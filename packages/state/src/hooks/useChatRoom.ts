import type { MessageSeen } from "@prisma/client";
import type { MessageFull, MessageReactionUpdate } from "@wave/db";
import type Pusher from "pusher-js";
import { useEffect, useRef } from "react";
import { useChatStore } from "../chat.store";
import { retainChatChannel } from "../chat-channels";
import { createReceiptQueue, createSyncQueue } from "../chat-recovery";
import { deserializeMessage } from "../deserialize-message";

type SharedChatRoomOptions = {
	chatId: string;
	senderId: string;
	messages: MessageFull[];
	isFocused: boolean;
	pusherClient: Pusher;
	onMarkAsSeen: (messageIds: string[]) => Promise<void>;
	onResync: () => Promise<void>;
	/** Shared conversation data changed; refetch the affected view. */
	onRoomChanged?: (
		change:
			| "pins"
			| "moments"
			| "location"
			| "places"
			| "appearance"
			| "drawing",
	) => void;
	/** Calls back when the app returns to the foreground or regains network; defaults to browser events. */
	subscribeToForeground?: (onForeground: () => void) => () => void;
};

const subscribeToBrowserForeground = (onForeground: () => void) => {
	const focus = () => {
		if (document.visibilityState === "visible") onForeground();
	};
	window.addEventListener("focus", focus);
	window.addEventListener("online", focus);
	document.addEventListener("visibilitychange", focus);
	return () => {
		window.removeEventListener("focus", focus);
		window.removeEventListener("online", focus);
		document.removeEventListener("visibilitychange", focus);
	};
};

export function useSharedChatRoom(options: SharedChatRoomOptions) {
	const { chatId, senderId, messages, isFocused, pusherClient } = options;
	const latest = useRef(options);
	latest.current = options;
	const receipts = useRef<ReturnType<typeof createReceiptQueue> | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: A different chat or participant must get a fresh acknowledgment queue.
	useEffect(() => {
		const worker = createReceiptQueue((ids) =>
			latest.current.onMarkAsSeen(ids),
		);
		receipts.current = worker;
		return () => {
			worker.dispose();
			receipts.current = null;
		};
	}, [chatId, senderId]);
	useEffect(() => {
		const ids = messages
			.filter(
				(item) =>
					item.chatId === chatId &&
					item.senderId !== senderId &&
					!item.id.startsWith("temp-") &&
					!item.deletedBy.some(
						(deleted) => deleted.deleteType === "EVERYONE",
					) &&
					!item.seenBy.some((seen) => seen.chatParticipantId === senderId),
			)
			.map((item) => item.id);
		receipts.current?.replace(ids, isFocused);
	}, [chatId, senderId, messages, isFocused]);

	useEffect(() => {
		const { channel, release } = retainChatChannel(pusherClient, chatId);
		const recovery = createSyncQueue(
			() => latest.current.onResync(),
			(value) => {
				useChatStore.setState((state) => ({
					syncState: { ...state.syncState, [chatId]: value },
				}));
			},
		);
		const apply = recovery.apply;
		const resync = () =>
			pusherClient.connection.state === "connected"
				? recovery.resync()
				: Promise.resolve();

		const presence = () => {
			const ids: string[] = [];
			channel.members.each((member: { id: string }) => ids.push(member.id));
			useChatStore.getState().setPresence(chatId, ids);
		};
		const subscribed = () => {
			presence();
			latest.current.onRoomChanged?.("appearance");
			latest.current.onRoomChanged?.("drawing");
			void resync();
		};
		const onNew = (message: MessageFull) =>
			apply(() =>
				useChatStore.getState().addMessage(deserializeMessage(message)),
			);
		const onSeen = (records: MessageSeen[]) =>
			apply(() =>
				useChatStore.getState().markAllMessagesAsSeen(
					records.map((record) => ({
						...record,
						seenAt: new Date(record.seenAt),
					})),
				),
			);
		const onDelivered = (data: {
			chatId: string;
			messageIds: string[];
			deliveredAt?: string;
		}) =>
			apply(() =>
				useChatStore
					.getState()
					.markMessagesDelivered(
						data.chatId,
						data.messageIds,
						data.deliveredAt,
					),
			);
		const onActivity = (data: {
			participantId: string;
			activity: "viewing" | "recording" | "left";
		}) =>
			useChatStore
				.getState()
				.setPeerActivity(chatId, data.participantId, data.activity);
		const onPins = () => latest.current.onRoomChanged?.("pins");
		const onMoments = () => latest.current.onRoomChanged?.("moments");
		const onLocation = () => latest.current.onRoomChanged?.("location");
		const onPlaces = () => latest.current.onRoomChanged?.("places");
		const onAppearance = () => latest.current.onRoomChanged?.("appearance");
		const onDrawing = () => latest.current.onRoomChanged?.("drawing");
		const onReact = (update: MessageReactionUpdate) =>
			apply(() => useChatStore.getState().applyMessageReaction(update));
		const onUnsent = (message: MessageFull) =>
			apply(() =>
				useChatStore.getState().applyUnsentMessage(deserializeMessage(message)),
			);
		const onEdited = (message: MessageFull) =>
			apply(() =>
				useChatStore.getState().updateMessage(deserializeMessage(message)),
			);
		const onTyping = (data: {
			participantId: string;
			typing: boolean;
			name: string;
		}) =>
			useChatStore
				.getState()
				.setTyping(chatId, data.participantId, data.name, data.typing);
		const connection = ({ current }: { current: string }) => {
			useChatStore.setState({ connectionState: current });
			if (current !== "connected")
				useChatStore.getState().setPresence(chatId, []);
		};
		channel.bind("pusher:subscription_succeeded", subscribed);
		channel.bind("pusher:member_added", presence);
		channel.bind("pusher:member_removed", presence);
		channel.bind("new-message", onNew);
		channel.bind("messages-seen", onSeen);
		channel.bind("messages-delivered", onDelivered);
		channel.bind("message-reaction", onReact);
		channel.bind("message-unsent", onUnsent);
		channel.bind("message-edited", onEdited);
		channel.bind("typing", onTyping);
		channel.bind("peer-activity", onActivity);
		channel.bind("pins-updated", onPins);
		channel.bind("moments-updated", onMoments);
		channel.bind("location-updated", onLocation);
		channel.bind("places-updated", onPlaces);
		channel.bind("appearance-updated", onAppearance);
		channel.bind("drawing-updated", onDrawing);
		pusherClient.connection.bind("state_change", connection);
		useChatStore.setState({ connectionState: pusherClient.connection.state });
		if (channel.subscribed) subscribed();
		const unsubscribeForeground = (
			latest.current.subscribeToForeground ?? subscribeToBrowserForeground
		)(() => void resync());
		const interval = setInterval(() => {
			if (latest.current.isFocused) void resync();
		}, 15000);
		return () => {
			recovery.dispose();
			release();
			clearInterval(interval);
			unsubscribeForeground();
			pusherClient.connection.unbind("state_change", connection);
			channel.unbind("pusher:subscription_succeeded", subscribed);
			channel.unbind("pusher:member_added", presence);
			channel.unbind("pusher:member_removed", presence);
			channel.unbind("new-message", onNew);
			channel.unbind("messages-seen", onSeen);
			channel.unbind("messages-delivered", onDelivered);
			channel.unbind("message-reaction", onReact);
			channel.unbind("message-unsent", onUnsent);
			channel.unbind("message-edited", onEdited);
			channel.unbind("typing", onTyping);
			channel.unbind("peer-activity", onActivity);
			channel.unbind("pins-updated", onPins);
			channel.unbind("moments-updated", onMoments);
			channel.unbind("location-updated", onLocation);
			channel.unbind("places-updated", onPlaces);
			channel.unbind("appearance-updated", onAppearance);
			channel.unbind("drawing-updated", onDrawing);
		};
	}, [chatId, pusherClient]);
}
