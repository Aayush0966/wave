import NetInfo from "@react-native-community/netinfo";
import { TRPCClientError } from "@trpc/client";
import type { MessageFull } from "@wave/db";
import { videoUploadStorage } from "@wave/db/schemas/direct-video";
import { create, useChatStore } from "@wave/state";
import { Directory, File, Paths } from "expo-file-system";
import { copyAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";
import { apiClient } from "./api-client";
import {
	cancelDirectVideoUpload,
	MediaUploadError,
	type PickedMedia,
	prepareVideoForChat,
	uploadMedia,
} from "./chat-media";
import { deserializeMessage } from "./deserialize-message";
import { env } from "./env";
import { haptics } from "./haptics";
import { describeError, logWarn } from "./logger";
import { storage } from "./storage";
import { toast } from "./toast";

type Submission = {
	id: string;
	chatId: string;
	senderId: string;
	text: string;
	file: PickedMedia | null;
	reply: MessageFull | null;
	replyToId?: string;
	editId?: string;
};

type Failure = { draft: Submission; reason: string; autoRetry?: boolean };
const failures = create<Record<string, Failure[]>>()(() => ({}));
const empty: Failure[] = [];
const messageQueues = new Map<string, Promise<void>>();
const uploadQueues = new Map<string, Promise<void>>();
const inFlight = new Set<string>();
let generation = 0;

type StoredSubmission = Omit<Submission, "reply"> & { autoRetry?: boolean };
type Outbox = {
	key: string;
	entries: Map<string, StoredSubmission>;
	ready: Promise<void>;
};
let active: Outbox | undefined;
let writes = Promise.resolve();
let online = true;

const validId = (id: unknown): id is string =>
	typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id);
const assetDirectory = () => new Directory(Paths.document, "wave-outbox");
const assetFile = (id: string) => new File(assetDirectory(), id);

function releaseFile(item: StoredSubmission) {
	if (!item.file || item.file.gifId || Platform.OS === "web") return;
	try {
		const file = assetFile(item.id);
		if (file.exists) file.delete();
	} catch (error) {
		logWarn(
			"chat",
			"Couldn’t remove a queued attachment",
			describeError(error),
		);
	}
}

function updateOutbox(box: Outbox, id: string, item?: StoredSubmission) {
	const write = writes.then(async () => {
		const next = new Map(box.entries);
		if (item) next.set(id, item);
		else next.delete(id);
		const saved = next.size
			? await storage.set(box.key, JSON.stringify([...next.values()]))
			: await storage.remove(box.key);
		if (!saved) throw new Error("Outbox storage is unavailable");
		box.entries = next;
	});
	writes = write.catch(() => {});
	return write;
}

function setFailure(draft: Submission, reason: string, autoRetry = false) {
	failures.setState((state) => ({
		[draft.senderId]: [
			...(state[draft.senderId] ?? []).filter(
				(item) => item.draft.id !== draft.id,
			),
			{ draft, reason, autoRetry },
		],
	}));
}

function waitForConnection(
	draft: Submission,
	reason = "Waiting for a connection.",
) {
	setFailure(draft, reason, true);
	const box = active;
	const saved = box?.entries.get(draft.id);
	if (box && saved && !saved.autoRetry)
		void updateOutbox(box, draft.id, { ...saved, autoRetry: true }).catch(
			(error: unknown) =>
				logWarn(
					"chat",
					"Couldn’t update the queued message",
					describeError(error),
				),
		);
}

function flushWaiting() {
	for (const items of Object.values(failures.getState()))
		for (const { draft, autoRetry } of items)
			if (autoRetry) retrySubmission(draft);
}

function forgetFailure(draft: Submission) {
	failures.setState((state) => ({
		[draft.senderId]: (state[draft.senderId] ?? []).filter(
			(item) => item.draft.id !== draft.id,
		),
	}));
}

async function clearStored(draft: Submission) {
	const box = active;
	if (box?.entries.has(draft.id)) {
		await updateOutbox(box, draft.id);
		releaseFile(draft);
	}
}

export function startOutbox(userId: string) {
	stopOutbox();
	if (!userId) return;
	const box: Outbox = {
		key: `wave:outbox:v1:${env.serverUrl}:${userId}`,
		entries: new Map(),
		ready: writes.then(async () => {
			const stored = await storage.get(box.key);
			if (!stored || active !== box) return;
			try {
				const items = JSON.parse(stored) as StoredSubmission[];
				for (const item of items) {
					if (
						!validId(item?.id) ||
						typeof item.senderId !== "string" ||
						typeof item.chatId !== "string" ||
						typeof item.text !== "string"
					)
						continue;
					box.entries.set(item.id, item);
					setFailure(
						{ ...item, reply: null },
						item.autoRetry
							? "Waiting for a connection."
							: "Saved on this device. Tap to retry.",
						item.autoRetry,
					);
				}
			} catch (error) {
				logWarn("chat", "Couldn’t read the outbox", describeError(error));
			}
		}),
	};
	active = box;
	let sawConnection = false;
	const unsubscribe = NetInfo.addEventListener((state) => {
		if (active !== box) return;
		const reconnected = !sawConnection || !online;
		sawConnection = true;
		online = state.isConnected !== false && state.isInternetReachable !== false;
		if (reconnected && online)
			void box.ready.then(() => {
				if (active === box && online) flushWaiting();
			});
	});
	return () => {
		unsubscribe();
		if (active === box) stopOutbox();
	};
}

function stopOutbox() {
	generation++;
	active = undefined;
	online = true;
	messageQueues.clear();
	uploadQueues.clear();
	inFlight.clear();
	failures.setState({}, true);
}

export function resetOutbox() {
	stopOutbox();
}

export const useFailedSends = (senderId: string) =>
	failures((state) => state[senderId] ?? empty);

export async function discardFailure(draft: Submission) {
	const failed = failures
		.getState()
		[draft.senderId]?.find((item) => item.draft.id === draft.id);
	if (!failed) return;
	const epoch = generation;
	forgetFailure(draft);
	try {
		await clearStored(draft);
		if (isDirectVideo(draft.file))
			void cancelDirectVideoUpload(draft.chatId, draft.id).catch(() => {});
	} catch {
		if (epoch !== generation) return;
		setFailure(draft, failed.reason, failed.autoRetry);
		toast.error("Couldn’t discard this message. Try again.");
	}
}

function isDirectVideo(file: PickedMedia | null) {
	if (file?.kind !== "video") return false;
	const policy = videoUploadStorage(file.size ?? 0);
	return policy === "cloudinary" || policy === "b2";
}

export function retrySubmission(draft: Submission) {
	if (
		!failures
			.getState()
			[draft.senderId]?.some((item) => item.draft.id === draft.id)
	)
		return;
	forgetFailure(draft);
	deliver(draft);
}

function showPendingMessage(item: Submission) {
	const { chatId, senderId, text, reply, file, id: clientMessageId } = item;
	const tempId = `temp-${clientMessageId}`;
	const replyToId = reply?.id ?? item.replyToId;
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
							storage: null,
							objectKey: null,
							sizeBytes: null,
							mimeType: null,
						},
					]
				: [],
		editedAt: null,
		replyToId: replyToId ?? null,
		replyTo: reply,
	});
}

export async function sendSubmission(item: Submission) {
	const box = active;
	if (!box) throw new Error("Wave is still preparing the outbox");
	const pendingShown = online && !item.file && !item.editId;
	// Text can appear immediately. Persist it before starting network delivery.
	if (pendingShown) showPendingMessage(item);
	const discardPreview = () => {
		if (pendingShown)
			useChatStore.getState().removePendingMessage(`temp-${item.id}`);
	};
	let draft = item;
	try {
		await box.ready;
		if (active !== box) throw new Error("The active session changed");
		if (item.file && !item.file.gifId && Platform.OS !== "web") {
			const copy = assetFile(item.id);
			assetDirectory().create({ idempotent: true, intermediates: true });
			const prepared = await prepareVideoForChat(item.file);
			try {
				if (active !== box) throw new Error("The active session changed");
				// Copy on the native file worker so large gallery files don't stall the chat.
				if (prepared.kind === "video")
					await copyAsync({ from: prepared.uri, to: copy.uri });
				else new File(prepared.uri).copy(copy);
				draft = {
					...item,
					file: { ...prepared, uri: copy.uri, size: copy.size },
				};
			} finally {
				if (prepared.uri !== item.file.uri) {
					try {
						new File(prepared.uri).delete();
					} catch {}
				}
			}
			if (active !== box) throw new Error("The active session changed");
		}
		// Web attachments can contain an in-memory File that cannot be serialized.
		if (!(Platform.OS === "web" && draft.file && !draft.file.gifId)) {
			const { reply, ...stored } = draft;
			await updateOutbox(box, draft.id, {
				...stored,
				replyToId: reply?.id ?? draft.replyToId,
				autoRetry: !online || isDirectVideo(draft.file),
			});
		}
	} catch (error) {
		discardPreview();
		releaseFile(draft);
		throw error;
	}
	if (active === box) deliver(draft, pendingShown);
	else discardPreview();
}

function deliver(item: Submission, pendingShown = false) {
	if (!online) {
		if (pendingShown)
			useChatStore.getState().removePendingMessage(`temp-${item.id}`);
		waitForConnection(item);
		return;
	}
	const { chatId, senderId } = item;
	const epoch = generation;
	const { text, reply, editId, id: clientMessageId } = item;
	const replyToId = reply?.id ?? item.replyToId;
	// The app sandbox path may change after an upgrade; rebuild persisted attachment paths.
	const file =
		item.file && !item.file.gifId && Platform.OS !== "web"
			? { ...item.file, uri: assetFile(item.id).uri }
			: item.file;
	const submissionKey = `${senderId}:${clientMessageId}`;
	if (inFlight.has(submissionKey)) return;
	inFlight.add(submissionKey);
	const tempId = `temp-${clientMessageId}`;
	if (!editId && !pendingShown) showPendingMessage({ ...item, file });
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
				void clearStored(item).catch((error: unknown) =>
					logWarn(
						"chat",
						"Couldn’t clear a delivered edit",
						describeError(error),
					),
				);
				return;
			}
			if (
				file &&
				!file.gifId &&
				Platform.OS !== "web" &&
				!assetFile(item.id).exists
			)
				throw new Error("Attachment is unavailable. Select it again.");
			const message = file
				? await uploadMedia(
						{
							media: file,
							chatId,
							content: text,
							clientMessageId,
							replyToId,
						},
						() => epoch === generation,
					)
				: deserializeMessage(
						await apiClient.message.createMessage.mutate({
							chatId,
							senderId,
							content: text,
							clientMessageId,
							replyToId,
							messageType: "TEXT",
							messageStatus: "SENT",
						}),
					);
			if (epoch !== generation) return;
			useChatStore.getState().replaceMessage(message, tempId);
			useChatStore.getState().incrementUnreadCount(chatId, 0, message);
			void clearStored(item).catch((error: unknown) =>
				logWarn(
					"chat",
					"Couldn’t clear a delivered message",
					describeError(error),
				),
			);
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
			if (confirmed) {
				void clearStored(item).catch((error: unknown) =>
					logWarn(
						"chat",
						"Couldn’t clear a delivered message",
						describeError(error),
					),
				);
				return;
			}
			store.removePendingMessage(tempId);
			haptics.warn();
			const code =
				error instanceof TRPCClientError ? error.data?.code : undefined;
			let reason = "Couldn’t send. Tap to retry.";
			if (!online) reason = "Waiting for a connection.";
			else if (
				code === "UNAUTHORIZED" ||
				(error instanceof MediaUploadError && error.status === 401)
			)
				reason = "Sign in again to send this message.";
			else if (
				code === "FORBIDDEN" ||
				(error instanceof MediaUploadError && error.status === 403)
			)
				reason = "Messaging is unavailable in this conversation.";
			else if (
				error instanceof MediaUploadError &&
				error.status >= 400 &&
				error.status < 500
			)
				reason = error.message;
			else if (
				error instanceof Error &&
				error.message === "Attachment is unavailable. Select it again."
			)
				reason = error.message;
			logWarn("chat", "A message send failed", describeError(error));
			if (!online) waitForConnection(item);
			else if (
				isDirectVideo(item.file) &&
				(!(error instanceof MediaUploadError) ||
					[408, 429].includes(error.status) ||
					error.status >= 500)
			)
				waitForConnection(item, "Upload paused. Tap to resume.");
			else {
				setFailure(item, reason);
				const box = active;
				const saved = box?.entries.get(item.id);
				if (box && saved?.autoRetry)
					void updateOutbox(box, item.id, { ...saved, autoRetry: false }).catch(
						(error: unknown) =>
							logWarn(
								"chat",
								"Couldn’t update the queued message",
								describeError(error),
							),
					);
			}
		}
	});
	queues.set(senderId, next);
	void next.finally(() => {
		if (epoch === generation) inFlight.delete(submissionKey);
		if (queues.get(senderId) === next) queues.delete(senderId);
	});
}
