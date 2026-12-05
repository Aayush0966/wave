import type { MessageFull } from "@wave/db";
import type Pusher from "pusher-js";
import { useEffect, useRef } from "react";
import { type Chat, useChatStore } from "../chat.store";
import { retainChatChannel, retainUserChannel } from "../chat-channels";

type SharedChatListOptions = {
	userId: string;
	chats: Chat[];
	pusherClient: Pusher;
	/** True while this chat is open and visible, so its new messages count as read. */
	isReading: (chatId: string) => boolean;
	/** A message from someone else arrived in a chat that is not being read. */
	onIncoming: (chat: Chat, message: MessageFull) => void;
	/** The server reports that the chat list changed; refetch it. */
	onListChanged: () => void;
	/** Acknowledge incoming messages as delivered while the client is online. */
	onDelivered?: (chatIds: string[]) => void;
	/** Your scheduled messages for a chat changed, possibly on another device. */
	onScheduledChanged?: (chatId: string) => void;
};

/** Keeps the chat list, unread counts, and presence live for every conversation. */
export function useSharedChatList(options: SharedChatListOptions) {
	const { userId, chats, pusherClient } = options;
	const latest = useRef(options);
	latest.current = options;
	const received = useRef(new Set<string>());

	useEffect(() => {
		for (const chat of chats) {
			if (chat.lastMessageId) received.current.add(chat.lastMessageId);
		}
		useChatStore.getState().setChats(chats);
		const ids = chats.map((chat) => chat.id);
		if (ids.length) latest.current.onDelivered?.(ids);
	}, [chats]);

	useEffect(() => {
		if (!userId) return;
		const { channel, release } = retainUserChannel(pusherClient, userId);
		const refresh = () => latest.current.onListChanged();
		const hidden = ({
			chatId,
			messageId,
		}: {
			chatId: string;
			messageId: string;
		}) => {
			useChatStore.getState().hideMessage(chatId, messageId);
			refresh();
		};
		channel.bind("chat-list-updated", refresh);
		channel.bind("pusher:subscription_succeeded", refresh);
		const scheduled = ({ chatId }: { chatId: string }) =>
			latest.current.onScheduledChanged?.(chatId);
		channel.bind("message-hidden", hidden);
		channel.bind("scheduled-updated", scheduled);
		return () => {
			channel.unbind("chat-list-updated", refresh);
			channel.unbind("pusher:subscription_succeeded", refresh);
			channel.unbind("message-hidden", hidden);
			channel.unbind("scheduled-updated", scheduled);
			release();
		};
	}, [userId, pusherClient]);

	const chatIds = chats
		.map((chat) => chat.id)
		.sort()
		.join(",");
	useEffect(() => {
		const cleanups = chatIds
			.split(",")
			.filter(Boolean)
			.map((id) => {
				const { channel, release } = retainChatChannel(pusherClient, id);
				const presence = () => {
					const ids: string[] = [];
					channel.members.each((member: { id: string }) => ids.push(member.id));
					useChatStore.getState().setPresence(id, ids);
				};
				const onNew = (message: MessageFull) => {
					if (received.current.has(message.id)) return;
					received.current.add(message.id);
					if (received.current.size > 5000)
						received.current.delete(
							received.current.values().next().value ?? "",
						);
					const chat = useChatStore
						.getState()
						.chats.find((chat) => chat.id === id);
					if (!chat) return;
					const reading = latest.current.isReading(id);
					const own = message.senderId === chat.participantId;
					const seen = message.seenBy.some(
						(record) => record.chatParticipantId === chat.participantId,
					);
					useChatStore
						.getState()
						.incrementUnreadCount(id, own || reading || seen ? 0 : 1, message);
					if (!own) latest.current.onDelivered?.([id]);
					if (!own && !reading && !seen && !chat.isBlocked)
						latest.current.onIncoming(chat, message);
				};
				const unsent = (message: MessageFull) => {
					useChatStore.getState().applyUnsentMessage(message);
					latest.current.onListChanged();
				};
				const edited = (message: MessageFull) =>
					useChatStore.getState().updateMessage(message);
				const status = (data: {
					userId: string;
					state: "active" | "background";
					client: string;
					at: string;
				}) =>
					useChatStore.getState().setPeerStatus(data.userId, {
						state: data.state,
						client: data.client,
						at: data.at,
					});
				channel.bind("peer-status", status);
				channel.bind("pusher:subscription_succeeded", presence);
				channel.bind("pusher:member_added", presence);
				channel.bind("pusher:member_removed", presence);
				channel.bind("new-message", onNew);
				channel.bind("message-unsent", unsent);
				channel.bind("message-edited", edited);
				if (channel.subscribed) presence();
				return () => {
					release();
					channel.unbind("pusher:subscription_succeeded", presence);
					channel.unbind("pusher:member_added", presence);
					channel.unbind("pusher:member_removed", presence);
					channel.unbind("new-message", onNew);
					channel.unbind("message-unsent", unsent);
					channel.unbind("message-edited", edited);
					channel.unbind("peer-status", status);
				};
			});
		return () => {
			for (const cleanup of cleanups) cleanup();
		};
	}, [chatIds, pusherClient]);
}
