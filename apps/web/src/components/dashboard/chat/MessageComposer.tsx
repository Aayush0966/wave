"use client";
import type { MessageFull } from "@wave/db";
import { type CatalogGif, gifPath } from "@wave/db/schemas/catalog-gif";
import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { type VoiceShape, voiceTime } from "@wave/db/schemas/voice";
import {
	startBrowserVoiceRecording,
	useChatStore,
	useVoiceRecording,
} from "@wave/state";
import {
	Camera,
	Mic,
	Paperclip,
	Send,
	Smile,
	Square,
	Trash2,
	X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MEDIA_ACCEPT, sendChatMedia, validateMedia } from "@/lib/chat-media";
import { deserializeMessage } from "@/lib/deserialize-message";
import { trpc } from "@/lib/trpc-client";
import VoicePlayer, { pausePlayingVoice, WaveBars } from "./VoicePlayer";

const WaveCamera = dynamic(() => import("./WaveCamera"), { ssr: false });
const ExpressionPicker = dynamic(() => import("./ExpressionPicker"));

type MessageComposerProps = {
	action: (formData: FormData) => Promise<MessageFull | null | undefined>;
	chatId: string;
	senderId: string;
	initialBlocked?: boolean;
};

const MessageComposer = ({
	action,
	chatId,
	senderId,
	initialBlocked = false,
}: MessageComposerProps) => {
	const blocked = useChatStore(
		(state) =>
			state.chats.find((chat) => chat.id === chatId)?.isBlocked ??
			initialBlocked,
	);
	const blockedByMe = useChatStore(
		(state) => state.chats.find((chat) => chat.id === chatId)?.blockedByMe,
	);
	const reply = useChatStore((state) => state.replyDrafts[chatId]);
	const edit = useChatStore((state) => state.editDrafts[chatId]);
	const editMutation = trpc.message.edit.useMutation();
	const typingMutation = trpc.message.typing.useMutation();
	const typingSend = useRef(typingMutation.mutate);
	typingSend.current = typingMutation.mutate;
	const lastTyping = useRef(0);
	const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const sendKey = useRef<string | null>(null);
	const normalDraft = useRef("");
	const stopTyping = () => {
		if (typingTimer.current) clearTimeout(typingTimer.current);
		if (lastTyping.current) typingSend.current({ chatId, typing: false });
		lastTyping.current = 0;
	};
	useEffect(
		() => () => {
			if (typingTimer.current) clearTimeout(typingTimer.current);
			if (lastTyping.current) typingSend.current({ chatId, typing: false });
		},
		[chatId],
	);
	const fileRef = useRef<HTMLInputElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<
		(File & { voice?: VoiceShape }) | CatalogGif | null
	>(null);
	const [preview, setPreview] = useState<string | null>(null);
	const [content, setContent] = useState("");
	const [sending, setSending] = useState(false);
	const sendingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [emojiOpen, setEmojiOpen] = useState(false);
	const [cameraOpen, setCameraOpen] = useState(false);
	const selectFile = (
		selected: (File & { voice?: VoiceShape }) | CatalogGif,
	) => {
		sendKey.current = null;
		setFile(selected);
		setError(null);
	};
	const voice = useVoiceRecording(
		startBrowserVoiceRecording,
		selectFile,
		toast.error,
	);
	const cancelVoice = voice.cancel;
	useEffect(() => {
		if (blocked || edit) {
			cancelVoice();
			setCameraOpen(false);
		}
	}, [blocked, cancelVoice, edit]);
	const recording = voice.state !== "idle";
	const changeContent = (value: string) => {
		setContent(value);
		sendKey.current = null;
		if (!value.trim()) {
			stopTyping();
			return;
		}
		if (Date.now() - lastTyping.current > 2000) {
			typingSend.current({ chatId, typing: true });
			lastTyping.current = Date.now();
		}
		if (typingTimer.current) clearTimeout(typingTimer.current);
		typingTimer.current = setTimeout(stopTyping, 3000);
	};
	const contentRef = useRef(content);
	contentRef.current = content;
	const previousEdit = useRef<string | null>(null);
	const previousReply = useRef(reply?.id);
	const replyId = reply?.id;
	useEffect(() => {
		if (edit) {
			if (!previousEdit.current) normalDraft.current = contentRef.current;
			setContent(edit.content || "");
			setFile(null);
			setEmojiOpen(false);
		} else if (previousEdit.current) {
			setContent(normalDraft.current);
			normalDraft.current = "";
		}
		previousEdit.current = edit?.id ?? null;
		sendKey.current = null;
	}, [edit]);
	useEffect(() => {
		if (replyId !== previousReply.current) {
			sendKey.current = null;
			previousReply.current = replyId;
		}
	}, [replyId]);

	useEffect(() => {
		if (!file) {
			setPreview(null);
			return;
		}
		if ("gifId" in file) {
			setPreview(gifPath(file.gifId));
			return;
		}
		const url = URL.createObjectURL(file);
		setPreview(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);

	const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (
			blocked ||
			recording ||
			sendingRef.current ||
			(!content.trim() && !file)
		)
			return;
		sendingRef.current = true;
		const submittedContent = content;
		setSending(true);
		setError(null);
		setEmojiOpen(false);
		const clientMessageId = sendKey.current ?? crypto.randomUUID();
		sendKey.current = clientMessageId;
		const temporaryMessageId = `temp-${clientMessageId}`;
		const formData = new FormData();
		formData.set("content", content.trim());
		formData.set("clientMessageId", clientMessageId);
		if (reply) formData.set("replyToId", reply.id);
		if (!edit) setContent("");
		try {
			if (!edit) {
				const attachmentUrl =
					file && ("gifId" in file ? gifPath(file.gifId) : preview);
				const now = new Date();
				useChatStore.getState().sendMessage({
					content: content.trim(),
					chatId,
					senderId,
					messageType: !file
						? "TEXT"
						: "gifId" in file || file.type.startsWith("image/")
							? "IMAGE"
							: file.type.startsWith("video/")
								? "VIDEO"
								: "AUDIO",
					id: temporaryMessageId,
					messageStatus: "PENDING",
					deliveredAt: null,
					callStatus: null,
					callKind: null,
					callDurationSeconds: null,
					createdAt: now,
					updatedAt: now,
					seenBy: [],
					reacts: [],
					deletedBy: [],
					MessageAttachment: attachmentUrl
						? [
								{
									id: temporaryMessageId,
									messageId: temporaryMessageId,
									attachmentUrl,
									durationMs:
										file && "voice" in file
											? (file.voice?.durationMs ?? null)
											: null,
									waveform:
										file && "voice" in file ? (file.voice?.waveform ?? []) : [],
									storage: null,
									objectKey: null,
									sizeBytes: null,
									mimeType: null,
								},
							]
						: [],
					clientMessageId,
					editedAt: null,
					replyToId: reply?.id ?? null,
					replyTo: reply ?? null,
				});
			}
			if (edit) {
				const saved = await editMutation.mutateAsync({
					messageId: edit.id,
					content: content.trim(),
				});
				useChatStore.getState().updateMessage(deserializeMessage(saved));
				useChatStore.getState().setEditDraft(chatId, null);
			} else if (file) {
				if ("gifId" in file) formData.set("gifId", file.gifId);
				else {
					formData.set("file", file);
					if (file.voice) formData.set("voice", JSON.stringify(file.voice));
				}
				formData.set("chatId", chatId);
				const message = deserializeMessage(await sendChatMedia(formData));
				useChatStore.getState().replaceMessage(message, temporaryMessageId);
				useChatStore.getState().incrementUnreadCount(chatId, 0, message);
			} else {
				const message = await action(formData);
				if (!message)
					throw new Error("Message could not be sent. Please try again.");
				useChatStore.getState().replaceMessage(message, temporaryMessageId);
				useChatStore.getState().incrementUnreadCount(chatId, 0, message);
			}
			sendKey.current = null;
			stopTyping();
			if (!edit) useChatStore.getState().setReplyDraft(chatId, null);
			setFile(null);
			if (fileRef.current) fileRef.current.value = "";
		} catch (error) {
			if (!edit) setContent(submittedContent);
			useChatStore.getState().removePendingMessage(temporaryMessageId);
			setError(
				error instanceof Error
					? error.message
					: "Could not send. Please try again.",
			);
		} finally {
			sendingRef.current = false;
			setSending(false);
		}
	};

	return (
		<div className="w-full shrink-0 px-3 py-3 sm:px-6">
			{blocked && (
				<p
					role="status"
					className="mb-2 text-gray-500 text-xs dark:text-text-secondary"
				>
					{blockedByMe
						? "You blocked this person. Unblock them from conversation options to send messages."
						: "Messaging is unavailable for this conversation."}
				</p>
			)}
			{(reply || edit) && (
				<div className="mb-2 flex items-center justify-between gap-3 rounded-xl border-emerald-500 border-l-2 bg-gray-100 p-3 text-sm dark:bg-gray-800">
					<div className="min-w-0">
						<p className="font-medium">
							{edit ? "Editing message" : "Replying to message"}
						</p>
						<p className="truncate text-gray-500">
							{(edit || reply)?.content ||
								mediaLabel((edit || reply)?.messageType) ||
								"Attachment"}
						</p>
					</div>
					<button
						type="button"
						disabled={sending || blocked}
						aria-label="Cancel reply or edit"
						onClick={() => {
							if (edit) {
								useChatStore.getState().setEditDraft(chatId, null);
							} else useChatStore.getState().setReplyDraft(chatId, null);
						}}
					>
						<X size={18} />
					</button>
				</div>
			)}
			{file && preview && (
				<div className="mb-2 flex items-center gap-3 rounded-xl bg-gray-100 p-3 dark:bg-gray-800">
					{file.type.startsWith("image/") ? (
						<img
							src={preview}
							alt="Selected attachment"
							className="h-24 max-w-48 rounded-lg object-contain"
						/>
					) : file.type.startsWith("audio/") ? (
						<VoicePlayer
							key={preview}
							src={preview}
							waveform={
								"voice" in file && file.voice ? file.voice.waveform : undefined
							}
							durationMs={
								"voice" in file && file.voice
									? file.voice.durationMs
									: undefined
							}
						/>
					) : (
						<video src={preview} controls className="h-32 max-w-64 rounded-lg">
							<track kind="captions" />
						</video>
					)}
					<span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
					<button
						type="button"
						disabled={sending || blocked}
						aria-label="Remove attachment"
						onClick={() => {
							setFile(null);
							sendKey.current = null;
							setError(null);
							if (fileRef.current) fileRef.current.value = "";
						}}
						className="rounded-full p-2 hover:bg-gray-200 dark:hover:bg-gray-700"
					>
						<X size={18} />
					</button>
				</div>
			)}
			{error && (
				<p role="alert" className="mb-2 text-red-600 text-sm">
					{error} Your draft is kept. Send again to retry.
				</p>
			)}
			{emojiOpen && !blocked && !recording && (
				<ExpressionPicker
					onEmoji={(emoji) => {
						const input = inputRef.current;
						const start = Math.min(
							content.length,
							Math.max(0, input?.selectionStart ?? content.length),
						);
						const end = Math.min(
							content.length,
							Math.max(start, input?.selectionEnd ?? start),
						);
						const next = content.slice(0, start) + emoji + content.slice(end);
						if (next.length > MAX_MESSAGE_LENGTH) {
							toast.error("Message is too long.");
							return;
						}
						changeContent(next);
						setEmojiOpen(false);
						requestAnimationFrame(() => {
							input?.focus();
							input?.setSelectionRange(
								start + emoji.length,
								start + emoji.length,
							);
						});
					}}
					onGif={
						edit
							? undefined
							: (entry) => {
									if (!entry.gifId) return;
									selectFile({
										gifId: entry.gifId,
										name: `${entry.name}.gif`,
										type: "image/gif",
									});
									setEmojiOpen(false);
								}
					}
					onLibrary={() => {
						if (fileRef.current) {
							fileRef.current.accept = "image/gif";
							fileRef.current.click();
						}
					}}
				/>
			)}
			{cameraOpen && !blocked && !edit && (
				<WaveCamera
					onClose={() => setCameraOpen(false)}
					onCapture={(captured) => {
						selectFile(captured);
						setCameraOpen(false);
					}}
				/>
			)}
			{recording ? (
				<div className="flex min-h-14 items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-3 dark:border-gray-700 dark:bg-gray-900">
					<button
						type="button"
						aria-label="Discard recording"
						disabled={voice.state !== "recording"}
						onClick={voice.cancel}
						className="rounded-full p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:hover:bg-gray-800"
					>
						<Trash2 size={18} />
					</button>
					{voice.state === "recording" ? (
						<div className="flex flex-1 items-center gap-3">
							<span className="text-sm tabular-nums">
								{voiceTime(voice.meter.seconds)}
							</span>
							<div className="w-36 max-w-full text-red-500">
								<WaveBars levels={voice.meter.levels} progress={1} />
							</div>
						</div>
					) : (
						<span role="status" className="flex-1 text-sm">
							{voice.state === "starting"
								? "Opening microphone…"
								: "Preparing recording…"}
						</span>
					)}
					<button
						type="button"
						aria-label="Stop recording"
						disabled={voice.state !== "recording"}
						onClick={() => void voice.stop()}
						className="rounded-full bg-red-600 p-2 text-white hover:bg-red-700 disabled:opacity-50"
					>
						<Square size={18} />
					</button>
				</div>
			) : (
				<form
					onSubmit={handleSubmit}
					className="flex w-full items-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 px-3 py-2 shadow-sm dark:border-gray-700 dark:bg-gray-900"
				>
					<input
						ref={fileRef}
						type="file"
						accept={MEDIA_ACCEPT}
						className="hidden"
						disabled={sending || blocked}
						onChange={(event) => {
							const selected = event.target.files?.[0];
							if (!selected) return;
							const validation = validateMedia(selected);
							if (validation) {
								toast.error(validation);
								event.target.value = "";
								return;
							}
							selectFile(selected);
							setEmojiOpen(false);
						}}
					/>
					<button
						type="button"
						disabled={sending || blocked || !!edit}
						aria-label="Open Wave camera"
						onClick={() => {
							setEmojiOpen(false);
							pausePlayingVoice();
							setCameraOpen(true);
						}}
						className="rounded-full p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:hover:bg-gray-800"
					>
						<Camera size={20} />
					</button>
					<button
						type="button"
						disabled={sending || blocked || !!edit}
						aria-label="Attach photo or video"
						title="Share image or video (up to 25 MB)"
						onClick={() => {
							if (fileRef.current) {
								fileRef.current.accept = MEDIA_ACCEPT;
								fileRef.current.click();
							}
						}}
						className="rounded-full p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:hover:bg-gray-800"
					>
						<Paperclip size={20} />
					</button>
					<button
						type="button"
						disabled={sending || blocked}
						aria-expanded={emojiOpen}
						aria-label={
							emojiOpen
								? "Close emoji and GIF picker"
								: "Open emoji and GIF picker"
						}
						onClick={() => setEmojiOpen(!emojiOpen)}
						className="rounded-full p-2 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:hover:bg-gray-800"
					>
						<Smile size={20} />
					</button>
					<input
						ref={inputRef}
						name="content"
						type="text"
						value={content}
						onChange={(event) => changeContent(event.target.value)}
						onBlur={stopTyping}
						disabled={sending || blocked}
						maxLength={MAX_MESSAGE_LENGTH}
						autoComplete="off"
						className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none dark:text-white"
						placeholder={
							edit
								? "Edit message…"
								: file
									? "Add a caption..."
									: "Type a message..."
						}
					/>
					{!edit && !file && !content.trim() && !sending ? (
						<button
							type="button"
							aria-label="Record voice message"
							disabled={blocked}
							onClick={() => {
								setEmojiOpen(false);
								pausePlayingVoice();
								void voice.start();
							}}
							className="rounded-full p-2 text-emerald-600 hover:bg-emerald-600/10 disabled:opacity-50 dark:text-emerald-400"
						>
							<Mic size={20} />
						</button>
					) : (
						<button
							type="submit"
							disabled={blocked || sending || (!content.trim() && !file)}
							aria-label={sending ? "Sending message" : "Send message"}
							className="rounded-full bg-emerald-600 p-2 text-white hover:bg-emerald-700 disabled:opacity-50"
						>
							{sending ? (
								<span className="text-xs">Sending…</span>
							) : (
								<Send size={18} />
							)}
						</button>
					)}
				</form>
			)}
		</div>
	);
};
export default MessageComposer;
