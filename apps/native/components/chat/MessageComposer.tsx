import Ionicons from "@expo/vector-icons/Ionicons";
import { gifOriginUrl } from "@wave/db/schemas/catalog-gif";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { voiceTime } from "@wave/db/schemas/voice";
import { useChatStore, useVoiceRecording } from "@wave/state";
import * as Crypto from "expo-crypto";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	TextInput,
	type TextInputInstance,
	View,
} from "react-native";
import Animated, {
	Easing,
	FadeInDown,
	FadeOutDown,
	interpolateColor,
	LinearTransition,
	useAnimatedStyle,
	useDerivedValue,
	withTiming,
} from "react-native-reanimated";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { useNativeVoiceRecorder } from "@/hooks/useNativeVoiceRecorder";
import { type PickedMedia, pickMedia, uploadMedia } from "@/lib/chat-media";
import { deserializeMessage } from "@/lib/deserialize-message";
import { haptics } from "@/lib/haptics";
import { mediaLabel } from "@/lib/message-format";
import { motion, useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import ExpressionPicker from "./ExpressionPicker";
import VoicePlayer, { pausePlayingVoice, WaveBars } from "./VoicePlayer";

type MessageComposerProps = {
	chatId: string;
	senderId: string;
	initialBlocked?: boolean;
};

function VoiceDraft({ file }: { file: PickedMedia }) {
	const [uri, setUri] = useState(file.uri);
	useEffect(() => {
		if (!file.file) {
			setUri(file.uri);
			return;
		}
		const url = URL.createObjectURL(file.file);
		setUri(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);
	return uri ? (
		<VoicePlayer
			key={uri}
			source={uri}
			waveform={file.voice?.waveform}
			durationMs={file.voice?.durationMs}
		/>
	) : null;
}

function SendButton({
	ready,
	sending,
	onPress,
}: {
	ready: boolean;
	sending: boolean;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	const active = useDerivedValue(() =>
		withTiming(ready || sending ? 1 : 0, motion.quick),
	);
	// The arrow tilts and the button fills as the draft becomes sendable.
	const style = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(
			active.value,
			[0, 1],
			[colors.raised, colors.bubbleOwn],
		),
		transform: [
			{ scale: 0.92 + active.value * 0.08 },
			{ rotate: `${(1 - active.value) * -25}deg` },
		],
	}));
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={sending ? "Sending message" : "Send message"}
			accessibilityState={{ disabled: !ready, busy: sending }}
			disabled={!ready}
			onPress={onPress}
			hitSlop={6}
		>
			<Animated.View
				style={[
					{
						width: 44,
						height: 44,
						borderRadius: 22,
						alignItems: "center",
						justifyContent: "center",
					},
					style,
				]}
			>
				{sending ? (
					<ActivityIndicator size="small" color={colors.bubbleOwnForeground} />
				) : (
					<Ionicons
						name="arrow-up"
						size={22}
						color={ready ? colors.bubbleOwnForeground : colors.subtle}
					/>
				)}
			</Animated.View>
		</Pressable>
	);
}

const MessageComposer = ({
	chatId,
	senderId,
	initialBlocked = false,
}: MessageComposerProps) => {
	const { colors } = useTheme();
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
	const createMutation = trpc.message.createMessage.useMutation();
	const editMutation = trpc.message.edit.useMutation();
	const typingMutation = trpc.message.typing.useMutation();
	const typingSend = useRef(typingMutation.mutate);
	typingSend.current = typingMutation.mutate;
	const lastTyping = useRef(0);
	const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const sendKey = useRef<string | null>(null);
	const normalDraft = useRef("");
	const inputRef = useRef<TextInputInstance>(null);
	const selection = useRef<{ start: number; end: number } | null>(null);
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
	const [file, setFile] = useState<PickedMedia | null>(null);
	const [content, setContent] = useState("");
	const [sending, setSending] = useState(false);
	const sendingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [emojiOpen, setEmojiOpen] = useState(false);
	const selectFile = (media: PickedMedia) => {
		sendKey.current = null;
		setFile(media);
		setError(null);
	};
	const recordVoice = useNativeVoiceRecorder();
	const voice = useVoiceRecording(recordVoice, selectFile, toast.error);
	const cancelVoice = voice.cancel;
	const focused = useIsFocused();
	useEffect(() => {
		if (blocked || edit || !focused) cancelVoice();
	}, [blocked, cancelVoice, edit, focused]);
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
			selection.current = null;
			inputRef.current?.focus();
		} else if (previousEdit.current) {
			setContent(normalDraft.current);
			normalDraft.current = "";
			selection.current = null;
		}
		previousEdit.current = edit?.id ?? null;
		sendKey.current = null;
	}, [edit]);
	useEffect(() => {
		if (replyId !== previousReply.current) {
			sendKey.current = null;
			previousReply.current = replyId;
			if (replyId) inputRef.current?.focus();
		}
	}, [replyId]);

	const handleSubmit = async () => {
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
		haptics.send();
		const clientMessageId = sendKey.current ?? Crypto.randomUUID();
		sendKey.current = clientMessageId;
		const temporaryMessageId = `temp-${clientMessageId}`;
		if (!edit) setContent("");
		try {
			if (edit) {
				const saved = await editMutation.mutateAsync({
					messageId: edit.id,
					content: content.trim(),
				});
				useChatStore.getState().updateMessage(deserializeMessage(saved));
				useChatStore.getState().setEditDraft(chatId, null);
			} else if (file) {
				const message = await uploadMedia({
					media: file,
					chatId,
					content: content.trim(),
					clientMessageId,
					replyToId: reply?.id,
				});
				useChatStore.getState().addMessage(message);
				useChatStore.getState().incrementUnreadCount(chatId, 0, message);
			} else {
				const now = new Date();
				useChatStore.getState().sendMessage({
					content: content.trim(),
					chatId,
					senderId,
					messageType: "TEXT",
					id: temporaryMessageId,
					messageStatus: "PENDING",
					createdAt: now,
					updatedAt: now,
					seenBy: [],
					reacts: [],
					deletedBy: [],
					MessageAttachment: [],
					clientMessageId,
					editedAt: null,
					replyToId: reply?.id ?? null,
					replyTo: reply
						? {
								id: reply.id,
								content: reply.content,
								messageType: reply.messageType,
								senderId: reply.senderId,
								deletedBy: reply.deletedBy,
							}
						: null,
				});
				const message = deserializeMessage(
					await createMutation.mutateAsync({
						clientMessageId,
						replyToId: reply?.id,
						chatId,
						content: content.trim(),
						messageType: "TEXT",
						senderId,
						messageStatus: "SENT",
					}),
				);
				useChatStore.getState().replaceMessage(message, temporaryMessageId);
				useChatStore.getState().incrementUnreadCount(chatId, 0, message);
			}
			sendKey.current = null;
			stopTyping();
			if (!edit) useChatStore.getState().setReplyDraft(chatId, null);
			setFile(null);
		} catch (error) {
			if (!edit) setContent(submittedContent);
			useChatStore.getState().removePendingMessage(temporaryMessageId);
			haptics.warn();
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

	const draft = edit || reply;
	return (
		<Animated.View
			layout={LinearTransition.duration(180).easing(Easing.out(Easing.cubic))}
			style={{
				backgroundColor: colors.background,
				borderTopWidth: 0.5,
				borderTopColor: colors.border,
			}}
		>
			{blocked && (
				<View accessibilityRole="summary" className="px-5 pt-3">
					<Text variant="caption" tone="muted">
						{blockedByMe
							? "You blocked this person. Unblock them from conversation options to send messages."
							: "Messaging is unavailable for this conversation."}
					</Text>
				</View>
			)}
			{draft && (
				<Animated.View
					key={draft.id + (edit ? "edit" : "reply")}
					entering={FadeInDown.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={FadeOutDown.duration(140)}
				>
					<View className="mx-3 mt-2 flex-row items-center gap-3 rounded-md bg-raised py-2 pr-1 pl-3">
						<View className="h-9 w-[3px] rounded-full bg-accent" />
						<View className="flex-1">
							<Text variant="meta" tone="accent">
								{edit ? "Editing message" : "Replying to message"}
							</Text>
							<Text variant="caption" tone="muted" numberOfLines={1}>
								{draft.content || mediaLabel(draft.messageType) || "Attachment"}
							</Text>
						</View>
						<IconButton
							icon="close"
							size={18}
							tone="muted"
							label={edit ? "Cancel edit" : "Cancel reply"}
							disabled={sending}
							onPress={() => {
								if (edit) useChatStore.getState().setEditDraft(chatId, null);
								else useChatStore.getState().setReplyDraft(chatId, null);
							}}
						/>
					</View>
				</Animated.View>
			)}
			{file && (
				<Animated.View
					entering={FadeInDown.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={FadeOutDown.duration(140)}
				>
					<View className="mx-3 mt-2 flex-row items-center gap-3 rounded-md bg-raised p-2">
						{file.kind === "audio" ? (
							<View className="flex-1">
								<VoiceDraft file={file} />
							</View>
						) : (
							<>
								<View>
									<Image
										source={{ uri: file.uri }}
										accessibilityLabel="Selected attachment"
										contentFit="cover"
										style={{ width: 56, height: 56, borderRadius: 10 }}
									/>
									{file.kind === "video" && (
										<View className="absolute inset-0 items-center justify-center">
											<Ionicons name="play-circle" size={24} color="#FFFFFF" />
										</View>
									)}
								</View>
								<View className="flex-1">
									<Text variant="label" numberOfLines={1}>
										{file.type === "image/gif"
											? "GIF"
											: file.kind === "video"
												? "Video"
												: "Photo"}{" "}
										ready to send
									</Text>
									<Text variant="caption" tone="muted">
										Add a caption below, or send it as is.
									</Text>
								</View>
							</>
						)}
						<IconButton
							icon="close"
							size={18}
							tone="muted"
							label="Remove attachment"
							disabled={sending}
							onPress={() => {
								sendKey.current = null;
								setFile(null);
								setError(null);
							}}
						/>
					</View>
				</Animated.View>
			)}
			{error && (
				<Animated.View entering={FadeInDown.duration(160)}>
					<Text
						variant="caption"
						tone="danger"
						accessibilityRole="alert"
						className="px-5 pt-2"
					>
						{error} Your draft is kept. Send again to retry.
					</Text>
				</Animated.View>
			)}
			{emojiOpen && !blocked && !recording && (
				<ExpressionPicker
					onEmoji={(emoji) => {
						const start = Math.min(
							content.length,
							Math.max(0, selection.current?.start ?? content.length),
						);
						const end = Math.min(
							content.length,
							Math.max(start, selection.current?.end ?? start),
						);
						const next = content.slice(0, start) + emoji + content.slice(end);
						if (next.length > MAX_MESSAGE_LENGTH) {
							toast.error("Message is too long.");
							return;
						}
						changeContent(next);
						const caret = start + emoji.length;
						selection.current = { start: caret, end: caret };
						setEmojiOpen(false);
						requestAnimationFrame(() => {
							inputRef.current?.focus();
							inputRef.current?.setSelection(caret, caret);
						});
					}}
					onGif={
						edit
							? undefined
							: (entry) => {
									if (!entry.gifId) return;
									selectFile({
										kind: "image",
										type: "image/gif",
										name: `${entry.name}.gif`,
										uri: entry.preview ?? gifOriginUrl(entry.gifId),
										gifId: entry.gifId,
									});
									setEmojiOpen(false);
								}
					}
					onLibrary={() => {
						void pickMedia(true)
							.then((result) => {
								if (!result) return;
								if ("error" in result) {
									toast.error(result.error);
									return;
								}
								selectFile(result.media);
								setEmojiOpen(false);
							})
							.catch(() => toast.error("Could not open the GIF library."));
					}}
				/>
			)}
			{recording ? (
				<View className="flex-row items-center gap-2 px-3 py-2">
					<IconButton
						icon="trash-outline"
						label="Discard recording"
						disabled={voice.state !== "recording"}
						onPress={voice.cancel}
					/>
					{voice.state === "recording" ? (
						<View className="flex-1 flex-row items-center gap-3">
							<Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
								{voiceTime(voice.meter.seconds)}
							</Text>
							<View className="flex-1">
								<WaveBars
									levels={voice.meter.levels}
									progress={1}
									color={colors.danger}
								/>
							</View>
						</View>
					) : (
						<Text
							accessibilityLiveRegion="polite"
							className="flex-1"
							variant="label"
						>
							{voice.state === "starting"
								? "Opening microphone…"
								: "Preparing recording…"}
						</Text>
					)}
					<IconButton
						icon="stop-circle-outline"
						label="Stop recording"
						tone="danger"
						filled
						disabled={voice.state !== "recording"}
						onPress={() => void voice.stop()}
					/>
				</View>
			) : (
				<View className="flex-row items-end gap-1 px-2.5 py-2">
					<IconButton
						icon="add"
						label="Share photo or video"
						filled
						disabled={sending || blocked || !!edit}
						onPress={() =>
							void pickMedia()
								.then((result) => {
									if (!result) return;
									if ("error" in result) {
										toast.error(result.error);
										return;
									}
									selectFile(result.media);
								})
								.catch(() => toast.error("Could not open the photo library."))
						}
					/>
					<View className="min-h-11 flex-1 flex-row items-end rounded-[22px] bg-raised pl-4">
						<TextInput
							ref={inputRef}
							accessibilityLabel="Message"
							value={content}
							onChangeText={changeContent}
							onSelectionChange={(event) => {
								selection.current = event.nativeEvent.selection;
							}}
							onBlur={stopTyping}
							editable={!blocked && !sending}
							multiline
							maxLength={MAX_MESSAGE_LENGTH}
							placeholder={
								blocked
									? "Messaging unavailable"
									: edit
										? "Edit message…"
										: file
											? "Add a caption…"
											: "Message"
							}
							placeholderTextColor={colors.subtle}
							selectionColor={colors.accent}
							className="flex-1 py-2.5 font-sans text-base text-foreground"
							style={{ maxHeight: 132 }}
						/>
						<IconButton
							icon={emojiOpen ? "happy" : "happy-outline"}
							label={
								emojiOpen
									? "Close emoji and GIF picker"
									: "Open emoji and GIF picker"
							}
							tone={emojiOpen ? "accent" : "muted"}
							disabled={blocked || sending}
							onPress={() => setEmojiOpen(!emojiOpen)}
						/>
					</View>
					{!edit && !file && !content.trim() && !sending ? (
						<IconButton
							icon="mic-outline"
							label="Record voice message"
							tone="accent"
							filled
							disabled={blocked}
							onPress={() => {
								setEmojiOpen(false);
								inputRef.current?.blur();
								pausePlayingVoice();
								void voice.start();
							}}
						/>
					) : (
						<SendButton
							ready={!blocked && !sending && (!!content.trim() || !!file)}
							sending={sending}
							onPress={() => void handleSubmit()}
						/>
					)}
				</View>
			)}
		</Animated.View>
	);
};

export default MessageComposer;
