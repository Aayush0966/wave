import type { MessageFull } from "@wave/db";
import { create, useChatStore } from "@wave/state";
import { apiClient } from "./api-client";
import { type PickedMedia, uploadMedia } from "./chat-media";
import { deserializeMessage } from "./deserialize-message";
import { haptics } from "./haptics";

type Submission = {
	id: string;
	chatId: string;
	senderId: string;
	text: string;
	file: PickedMedia | null;
	reply: MessageFull | null;
	editId?: string;
};

type Failure = { draft: Submission; reason: string };
const failures = create<Record<string, Failure[]>>()(() => ({}));
const empty: Failure[] = [];
const messageQueues = new Map<string, Promise<void>>();
const uploadQueues = new Map<string, Promise<void>>();
const inFlight = new Set<string>();
let generation = 0;

// Participant IDs are unique to a user in a conversation.
export const useFailedSends = (senderId: string) =>
	failures((state) => state[senderId] ?? empty);
export function discardFailure(draft: Submission) {
	const list = failures.getState()[draft.senderId] ?? [];
	failures.setState({
		[draft.senderId]: list.filter((item) => item.draft.id !== draft.id),
	});
}

export function retrySubmission(draft: Submission) {
	if (
		!failures
			.getState()
			[draft.senderId]?.some((item) => item.draft.id === draft.id)
	)
		return;
	discardFailure(draft);
	sendSubmission(draft);
}

export function resetOutbox() {
	generation++;
	messageQueues.clear();
	uploadQueues.clear();
	inFlight.clear();
	failures.setState({}, true);
}

export function sendSubmission(item: Submission) {
	const { chatId, senderId } = item;
	const epoch = generation;
	const { text, file, reply, editId, id: clientMessageId } = item;
	const submissionKey = `${senderId}:${clientMessageId}`;
	if (inFlight.has(submissionKey)) return;
	inFlight.add(submissionKey);
	const tempId = `temp-${clientMessageId}`;
	if (!editId) {
		const now = new Date();
		useChatStore.getState().sendMessage({
			id: tempId,
			chatId,
			senderId,
			clientMessageId,
			content: text || (file?.kind === "image" ? null : (file?.name ?? null)),
			callStatus: null,
			callKind: null,
			callDurationSeconds: null,
			messageType:
				file?.kind === "audio"
					? "AUDIO"
					: file?.kind === "video"
						? "VIDEO"
						: file
							? "IMAGE"
							: "TEXT",
			messageStatus: "PENDING",
			deliveredAt: null,
			createdAt: now,
			updatedAt: now,
			seenBy: [],
			reacts: [],
			deletedBy: [],
			MessageAttachment:
				file?.kind === "image"
					? [
							{
								id: tempId,
								messageId: tempId,
								attachmentUrl: file.uri,
								durationMs: null,
								waveform: [],
							},
						]
					: [],
			editedAt: null,
			replyToId: reply?.id ?? null,
			replyTo: reply,
		});
	}
	// Keep text sends ordered without waiting for an attachment to upload.
	const queues = file ? uploadQueues : messageQueues;
	const previous = queues.get(senderId) ?? Promise.resolve();
	const next = previous.then(async () => {
		if (epoch !== generation) return;
		try {
			if (editId) {
				const saved = await apiClient.message.edit.mutate({
					messageId: editId,
					content: text,
				});
				if (epoch !== generation) return;
				useChatStore.getState().updateMessage(deserializeMessage(saved));
				return;
			}
			const message = file
				? await uploadMedia({
						media: file,
						chatId,
						content: text,
						clientMessageId,
						replyToId: reply?.id,
					})
				: deserializeMessage(
						await apiClient.message.createMessage.mutate({
							chatId,
							senderId,
							content: text,
							clientMessageId,
							replyToId: reply?.id,
							messageType: "TEXT",
							messageStatus: "SENT",
						}),
					);
			if (epoch !== generation) return;
			useChatStore.getState().replaceMessage(message, tempId);
			useChatStore.getState().incrementUnreadCount(chatId, 0, message);
		} catch (error) {
			if (epoch !== generation) return;
			const store = useChatStore.getState();
			const confirmed =
				!editId &&
				store.chatMessages[chatId]?.some((id) => {
					const message = store.messagesById[id];
					return (
						id !== tempId &&
						message?.senderId === senderId &&
						message.clientMessageId === clientMessageId
					);
				});
			if (confirmed) return;
			store.removePendingMessage(tempId);
			haptics.warn();
			failures.setState((state) => ({
				[senderId]: [
					...(state[senderId] ?? []),
					{
						draft: item,
						reason: error instanceof Error ? error.message : "Could not send.",
					},
				],
			}));
		}
	});
	queues.set(senderId, next);
	void next.finally(() => {
		if (epoch === generation) inFlight.delete(submissionKey);
		if (queues.get(senderId) === next) queues.delete(senderId);
	});
}
