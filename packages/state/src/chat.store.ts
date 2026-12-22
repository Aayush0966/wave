import type { MessageSeen } from "@prisma/client";
import type { MessageFull, MessageReactionUpdate } from "@wave/db";
import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { create } from "zustand";
import { devtools } from "zustand/middleware";

export type Chat = {
	id: string;
	participantId: string;
	otherUserId: string | null;
	isBlocked: boolean;
	blockedByMe: boolean;
	title: string;
	image: string | null;
	lastMessage: string;
	lastMessageId?: string;
	lastPhotoUrl?: string;
	lastMessageType?: MessageFull["messageType"];
	name: string | null;
	/** The person's own name when `name` is a nickname you gave them. */
	realName: string | null;
	lastMessageSentBy: string;
	time: string | null;
	unseenMessageCount: number;
};

export type ChatFallback = Pick<
	Chat,
	| "id"
	| "participantId"
	| "otherUserId"
	| "isBlocked"
	| "blockedByMe"
	| "title"
	| "image"
	| "name"
>;

/** Prefer the live inbox entry; fall back to room metadata for newly created chats before the inbox refreshes. */
export function resolveChatSummary(
	listChat: Chat | undefined,
	fallback?: ChatFallback | null,
): Chat | null {
	if (listChat) return listChat;
	if (!fallback) return null;
	return {
		...fallback,
		realName: null,
		lastMessage: "",
		lastMessageSentBy: "",
		time: null,
		unseenMessageCount: 0,
	};
}

const sortChats = (chats: Chat[]) =>
	[...chats].sort(
		(a, b) =>
			(new Date(b.time ?? 0).getTime() || 0) -
			(new Date(a.time ?? 0).getTime() || 0),
	);

export type PeerActivityState = {
	activity: "viewing" | "recording";
	expiresAt: number;
};
export type PeerStatus = {
	state: "active" | "background";
	client: string;
	at: string;
};

type ChatStore = {
	/** What each person is doing inside a conversation, by participant. */
	activityByChat: Record<string, Record<string, PeerActivityState>>;
	setPeerActivity: (
		chatId: string,
		participantId: string,
		activity: "viewing" | "recording" | "left",
	) => void;
	/** Whether each person has Wave open or in the background, by user. */
	peerStatus: Record<string, PeerStatus>;
	setPeerStatus: (userId: string, status: PeerStatus) => void;
	messageFocus: { chatId: string; messageId: string; requestId: number } | null;
	focusMessage: (chatId: string, messageId: string) => void;
	chats: Chat[];
	hiddenMessageIds: Record<string, boolean>;
	replyDrafts: Record<string, MessageFull | null>;
	editDrafts: Record<string, MessageFull | null>;
	presenceByChat: Record<string, string[]>;
	typingByChat: Record<
		string,
		Record<string, { name: string; expiresAt: number }>
	>;
	connectionState: string;
	syncState: Record<string, string>;
	setReplyDraft: (chatId: string, message: MessageFull | null) => void;
	setEditDraft: (chatId: string, message: MessageFull | null) => void;
	setPresence: (chatId: string, ids: string[]) => void;
	setTyping: (
		chatId: string,
		participantId: string,
		name: string,
		typing: boolean,
	) => void;
	mergeMessages: (
		chatId: string,
		messages: MessageFull[],
		participantId: string,
	) => void;
	updateMessage: (message: MessageFull) => void;
	cacheMessages: (messages: MessageFull[]) => void;
	hideMessage: (chatId: string, messageId: string) => void;
	setChats: (chats: Chat[]) => void;
	addChat: (chat: Chat) => void;
	messagesById: Record<string, MessageFull>;
	chatMessages: Record<string, string[]>;
	removePendingMessage: (messageId: string) => void;
	applyUnsentMessage: (message: MessageFull) => void;
	sendMessage: (message: MessageFull) => void;
	addMessage: (message: MessageFull) => void;
	replaceMessage: (message: MessageFull, tempId: string) => void;
	applyMessageReaction: (update: MessageReactionUpdate) => void;
	markMessageAsSeen: (seenRecord: MessageSeen) => void;
	markAllMessagesAsSeen: (seenRecord: MessageSeen[]) => void;
	markMessagesDelivered: (
		chatId: string,
		messageIds: string[],
		deliveredAt?: string | Date,
	) => void;
	prependMessages: (chatId: string, olderMessages: MessageFull[]) => void;
	setInitialMessages: (chatId: string, messages: MessageFull[]) => void;
	incrementUnreadCount: (
		chatId: string,
		count?: number,
		lastMessage?: MessageFull,
	) => void;
	resetUnreadCount: (chatId: string) => void;
};

function pendingCopy(state: ChatStore, message: MessageFull, tempId?: string) {
	if (!tempId && !message.clientMessageId) return;
	const pending =
		state.messagesById[tempId ?? `temp-${message.clientMessageId}`];
	return pending &&
		pending.id !== message.id &&
		pending.chatId === message.chatId &&
		pending.senderId === message.senderId
		? pending
		: undefined;
}

// HTTP, realtime and catch-up can confirm the same send in any order.
function addOrConfirmMessage(
	state: ChatStore,
	message: MessageFull,
	tempId?: string,
) {
	const ids = state.chatMessages[message.chatId] ?? [];
	const pending = pendingCopy(state, message, tempId);
	if (
		state.hiddenMessageIds[message.id] ||
		(!pending && ids.includes(message.id))
	)
		return state;
	if (
		message.id.startsWith("temp-") &&
		message.clientMessageId &&
		ids.some((id) => {
			const saved = state.messagesById[id];
			return (
				saved?.senderId === message.senderId &&
				saved.clientMessageId === message.clientMessageId
			);
		})
	)
		return state;

	const messagesById = {
		...state.messagesById,
		[message.id]: state.messagesById[message.id] ?? message,
	};
	if (pending) delete messagesById[pending.id];
	return {
		messagesById,
		chatMessages: {
			...state.chatMessages,
			[message.chatId]: pending
				? [...new Set(ids.map((id) => (id === pending.id ? message.id : id)))]
				: [...ids, message.id],
		},
	};
}

function hideMessage(state: ChatStore, chatId: string, messageId: string) {
	return {
		chats: state.chats.map((chat) =>
			chat.id === chatId && chat.lastMessageId === messageId
				? { ...chat, lastPhotoUrl: undefined, lastMessageType: undefined }
				: chat,
		),
		hiddenMessageIds: { ...state.hiddenMessageIds, [messageId]: true },
		chatMessages: {
			...state.chatMessages,
			[chatId]: (state.chatMessages[chatId] ?? []).filter(
				(id) => id !== messageId,
			),
		},
		replyDrafts: {
			...state.replyDrafts,
			[chatId]:
				state.replyDrafts[chatId]?.id === messageId
					? null
					: (state.replyDrafts[chatId] ?? null),
		},
		editDrafts: {
			...state.editDrafts,
			[chatId]:
				state.editDrafts[chatId]?.id === messageId
					? null
					: (state.editDrafts[chatId] ?? null),
		},
	};
}

const isUnsent = (message: MessageFull) =>
	message.deletedBy.some((deleted) => deleted.deleteType === "EVERYONE");

function inboxPhoto(message: MessageFull) {
	return message.messageType === "IMAGE" && !isUnsent(message)
		? message.MessageAttachment[0]?.attachmentUrl
		: undefined;
}

function replyPreview(message: MessageFull): MessageFull["replyTo"] {
	return isUnsent(message)
		? null
		: {
				id: message.id,
				content: message.content,
				messageType: message.messageType,
				senderId: message.senderId,
				deletedBy: message.deletedBy,
			};
}

// Catch-up returns freshly deserialized objects even when their contents are unchanged.
function sameSnapshot(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (a instanceof Date || b instanceof Date)
		return (
			a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
		);
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keys = Object.keys(left);
	return (
		keys.length === Object.keys(right).length &&
		keys.every(
			(key) => Object.hasOwn(right, key) && sameSnapshot(left[key], right[key]),
		)
	);
}

function applyMessageUpdates(state: ChatStore, messages: MessageFull[]) {
	const changed = new Map<string, MessageFull>();
	const replies = new Map<string, MessageFull["replyTo"]>();
	let { replyDrafts, editDrafts } = state;
	for (const message of messages) {
		const prior = changed.get(message.id) ?? state.messagesById[message.id];
		const unsent = isUnsent(message);
		if (
			prior &&
			((isUnsent(prior) && !unsent) ||
				new Date(prior.updatedAt).getTime() >
					new Date(message.updatedAt).getTime() ||
				sameSnapshot(prior, message))
		)
			continue;
		changed.set(message.id, message);
		const preview = replyPreview(message);
		if (!prior || !sameSnapshot(replyPreview(prior), preview))
			replies.set(message.id, preview);
		if (unsent && replyDrafts[message.chatId]?.id === message.id)
			replyDrafts = { ...replyDrafts, [message.chatId]: null };
		if (unsent && editDrafts[message.chatId]?.id === message.id)
			editDrafts = { ...editDrafts, [message.chatId]: null };
	}
	if (!changed.size) return state;

	const messagesById = { ...state.messagesById };
	for (const message of changed.values()) messagesById[message.id] = message;
	if (replies.size) {
		for (const message of Object.values(messagesById)) {
			const replyTo = message.replyToId
				? replies.get(message.replyToId)
				: undefined;
			if (replyTo !== undefined && !sameSnapshot(message.replyTo, replyTo))
				messagesById[message.id] = { ...message, replyTo };
		}
	}

	let chats = state.chats;
	for (const [index, chat] of chats.entries()) {
		const message = chat.lastMessageId && changed.get(chat.lastMessageId);
		if (!message) continue;
		const lastMessage = isUnsent(message)
			? "Message unsent"
			: message.content || mediaLabel(message.messageType);
		const lastPhotoUrl = inboxPhoto(message);
		const lastMessageType = isUnsent(message) ? undefined : message.messageType;
		if (
			lastMessage === chat.lastMessage &&
			lastPhotoUrl === chat.lastPhotoUrl &&
			lastMessageType === chat.lastMessageType
		)
			continue;
		if (chats === state.chats) chats = [...chats];
		chats[index] = { ...chat, lastMessage, lastMessageType, lastPhotoUrl };
	}
	return { ...state, messagesById, replyDrafts, editDrafts, chats };
}

export const useChatStore = create<ChatStore>()(
	devtools((set, get) => ({
		activityByChat: {},
		setPeerActivity: (chatId, participantId, activity) =>
			set((state) => {
				const people = { ...state.activityByChat[chatId] };
				if (activity === "left") delete people[participantId];
				else
					people[participantId] = {
						activity,
						// Viewing is refreshed every 30 seconds; recording lasts as long as a voice note.
						expiresAt: Date.now() + (activity === "viewing" ? 45_000 : 120_000),
					};
				return {
					activityByChat: { ...state.activityByChat, [chatId]: people },
				};
			}),
		peerStatus: {},
		setPeerStatus: (userId, status) =>
			set((state) => ({
				peerStatus: { ...state.peerStatus, [userId]: status },
			})),
		messageFocus: null,
		focusMessage: (chatId, messageId) =>
			set((state) => ({
				messageFocus: {
					chatId,
					messageId,
					requestId: (state.messageFocus?.requestId ?? 0) + 1,
				},
			})),
		chats: [],
		hiddenMessageIds: {},
		replyDrafts: {},
		editDrafts: {},
		presenceByChat: {},
		typingByChat: {},
		connectionState: "connecting",
		syncState: {},
		setReplyDraft: (chatId, message) =>
			set((state) => ({
				replyDrafts: { ...state.replyDrafts, [chatId]: message },
				editDrafts: { ...state.editDrafts, [chatId]: null },
			})),
		setEditDraft: (chatId, message) =>
			set((state) => ({
				editDrafts: { ...state.editDrafts, [chatId]: message },
				replyDrafts: { ...state.replyDrafts, [chatId]: null },
			})),
		setPresence: (chatId, ids) =>
			set((state) => ({
				presenceByChat: { ...state.presenceByChat, [chatId]: ids },
			})),
		setTyping: (chatId, participantId, name, typing) =>
			set((state) => {
				const participants = { ...state.typingByChat[chatId] };
				if (typing)
					participants[participantId] = { name, expiresAt: Date.now() + 5000 };
				else delete participants[participantId];
				return {
					typingByChat: { ...state.typingByChat, [chatId]: participants },
				};
			}),
		hideMessage: (chatId, messageId) =>
			set((state) => hideMessage(state, chatId, messageId)),
		updateMessage: (message) =>
			set((state) => applyMessageUpdates(state, [message])),
		cacheMessages: (messages) =>
			set((state) => applyMessageUpdates(state, messages)),
		mergeMessages: (chatId, messages, participantId) =>
			set((state) => {
				let next = state;
				const visible: MessageFull[] = [];
				for (const message of messages) {
					if (pendingCopy(next, message))
						next = { ...next, ...addOrConfirmMessage(next, message) };
					if (
						message.deletedBy.some(
							(deleted) =>
								deleted.deleteType === "SELF" &&
								deleted.chatParticipantId === participantId,
						)
					) {
						if (!next.hiddenMessageIds[message.id])
							next = { ...next, ...hideMessage(next, chatId, message.id) };
					} else if (!next.hiddenMessageIds[message.id]) {
						visible.push(message);
					}
				}

				next = applyMessageUpdates(next, visible);
				const ids = next.chatMessages[chatId] ?? [];
				const mergedIds = new Set(ids);
				for (const message of visible) {
					if (!next.hiddenMessageIds[message.id]) mergedIds.add(message.id);
				}
				if (mergedIds.size === ids.length && ids === state.chatMessages[chatId])
					return next;
				if (!mergedIds.size && !ids.length) return next;
				return {
					...next,
					chatMessages: {
						...next.chatMessages,
						[chatId]: [...mergedIds].sort(
							(a, b) =>
								new Date(next.messagesById[a]?.createdAt ?? 0).getTime() -
									new Date(next.messagesById[b]?.createdAt ?? 0).getTime() ||
								a.localeCompare(b),
						),
					},
				};
			}),
		messagesById: {},
		chatMessages: {},
		setChats: (chats) => set({ chats: sortChats(chats) }),
		addChat: (chat) => set({ chats: sortChats([...get().chats, chat]) }),
		removePendingMessage: (messageId) =>
			set((state) => {
				const message = state.messagesById[messageId];
				if (!message || !messageId.startsWith("temp-")) return state;
				const messagesById = { ...state.messagesById };
				delete messagesById[messageId];
				return {
					messagesById,
					chatMessages: {
						...state.chatMessages,
						[message.chatId]: (state.chatMessages[message.chatId] ?? []).filter(
							(id) => id !== messageId,
						),
					},
				};
			}),
		applyUnsentMessage: (message) => {
			get().updateMessage(message);
			set((state) => ({
				messagesById: { ...state.messagesById, [message.id]: message },
				chats: state.chats.map((chat) =>
					chat.id === message.chatId && chat.lastMessageId === message.id
						? {
								...chat,
								lastMessage: "Message unsent",
								lastPhotoUrl: undefined,
								lastMessageType: undefined,
							}
						: chat,
				),
			}));
		},
		sendMessage: (message) => get().addMessage(message),
		replaceMessage: (message, tempId) =>
			set((state) => addOrConfirmMessage(state, message, tempId)),
		addMessage: (message) =>
			set((state) => addOrConfirmMessage(state, message)),
		applyMessageReaction: ({ messageId, reactedById, reaction }) =>
			set((state) => {
				const message = state.messagesById[messageId];
				if (
					!message ||
					message.deletedBy.some((item) => item.deleteType === "EVERYONE")
				)
					return state;
				const reacts = message.reacts.filter(
					(item) => item.reactedById !== reactedById,
				);
				if (reaction) reacts.push(reaction);
				return {
					messagesById: {
						...state.messagesById,
						[messageId]: { ...message, reacts },
					},
				};
			}),
		markMessageAsSeen: (seenRecord: MessageSeen) => {
			set((state) => {
				const message = state.messagesById[seenRecord.messageId];
				if (!message) return state;
				const alreadySeen = message.seenBy.some(
					(s: MessageSeen) =>
						s.chatParticipantId === seenRecord.chatParticipantId,
				);
				if (alreadySeen) return state;
				return {
					messagesById: {
						...state.messagesById,
						[seenRecord.messageId]: {
							...message,
							seenBy: [...(message.seenBy ?? []), seenRecord],
						},
					},
				};
			});
		},
		markAllMessagesAsSeen: (seenRecord: MessageSeen[]) => {
			set((state) => {
				const seenMap = new Map(seenRecord.map((s) => [s.messageId, s]));
				const updatedMessagesById = { ...state.messagesById };
				let stateChanged = false;

				seenMap.forEach((seenRecord, messageId) => {
					const message = updatedMessagesById[messageId];
					if (!message) return;
					const alreadySeen = message.seenBy.some(
						(s: MessageSeen) =>
							s.chatParticipantId === seenRecord.chatParticipantId,
					);
					if (!alreadySeen) {
						stateChanged = true;
						updatedMessagesById[messageId] = {
							...message,
							seenBy: [...message.seenBy, seenRecord],
						};
					}
				});
				if (!stateChanged) return state;
				return {
					messagesById: updatedMessagesById,
				};
			});
		},
		markMessagesDelivered: (
			chatId: string,
			messageIds: string[],
			deliveredAt?: string | Date,
		) => {
			if (!messageIds.length) return;
			set((state) => {
				const ids = new Set(messageIds);
				const updatedMessagesById = { ...state.messagesById };
				let changed = false;
				for (const id of ids) {
					const message = updatedMessagesById[id];
					if (
						!message ||
						message.chatId !== chatId ||
						message.messageStatus !== "SENT"
					)
						continue;
					changed = true;
					updatedMessagesById[id] = {
						...message,
						messageStatus: "DELIVERED",
						deliveredAt: deliveredAt ? new Date(deliveredAt) : new Date(),
					};
				}
				return changed ? { messagesById: updatedMessagesById } : state;
			});
		},
		prependMessages: (chatId: string, olderMessages: MessageFull[]) => {
			for (const message of olderMessages) {
				if (pendingCopy(get(), message)) get().addMessage(message);
			}
			set((state) => {
				const existingMessagesIds = state.chatMessages[chatId] ?? [];
				const newMessagesById = { ...state.messagesById };
				const incomingMessagesIds: string[] = [];
				olderMessages.forEach((message) => {
					if (state.hiddenMessageIds[message.id]) return;
					const cached = state.messagesById[message.id];
					newMessagesById[message.id] = cached?.deletedBy.some(
						(deleted) => deleted.deleteType === "EVERYONE",
					)
						? cached
						: message;

					if (!existingMessagesIds.includes(message.id)) {
						incomingMessagesIds.push(message.id);
					}
				});

				return {
					messagesById: newMessagesById,
					chatMessages: {
						...state.chatMessages,
						[chatId]: [...incomingMessagesIds, ...existingMessagesIds],
					},
				};
			});
		},
		setInitialMessages: (chatId, messages) => {
			if (!get().chatMessages[chatId]?.length) {
				get().prependMessages(chatId, messages);
				return;
			}
			for (const message of messages) {
				if (pendingCopy(get(), message)) get().addMessage(message);
			}
			set((state) => {
				const ids = state.chatMessages[chatId] ?? [];
				const present = new Set(ids);
				const missing = messages.filter(
					(message) =>
						!present.has(message.id) && !state.hiddenMessageIds[message.id],
				);
				if (!missing.length) return state;
				const messagesById = { ...state.messagesById };
				for (const message of missing) messagesById[message.id] ??= message;
				return {
					messagesById,
					chatMessages: {
						...state.chatMessages,
						[chatId]: [...ids, ...missing.map((message) => message.id)].sort(
							(a, b) =>
								new Date(messagesById[a]?.createdAt ?? 0).getTime() -
									new Date(messagesById[b]?.createdAt ?? 0).getTime() ||
								a.localeCompare(b),
						),
					},
				};
			});
		},

		resetUnreadCount: (chatId: string) =>
			set((state) => {
				if (
					!state.chats.some(
						(chat) => chat.id === chatId && chat.unseenMessageCount > 0,
					)
				)
					return state;
				return {
					chats: state.chats.map((chat) =>
						chat.id === chatId
							? {
									...chat,
									unseenMessageCount: 0,
								}
							: chat,
					),
				};
			}),

		incrementUnreadCount: (
			chatId: string,
			count = 1,
			latestMessage?: MessageFull,
		) =>
			set((state) => ({
				chats: sortChats(
					state.chats.map((chat) => {
						if (chat.id !== chatId) return chat;
						return {
							...chat,
							unseenMessageCount: (chat.unseenMessageCount ?? 0) + count,
							...(latestMessage &&
								(!chat.time ||
									new Date(latestMessage.createdAt).getTime() >=
										new Date(chat.time).getTime()) && {
									lastMessage:
										latestMessage.content ||
										mediaLabel(latestMessage.messageType),
									lastMessageId: latestMessage.id,
									lastPhotoUrl: inboxPhoto(latestMessage),
									lastMessageType: latestMessage.messageType,
									lastMessageSentBy: latestMessage.senderId,
									time: new Date(latestMessage.createdAt).toISOString(),
								}),
						};
					}),
				),
			})),
	})),
);
