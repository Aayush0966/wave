import Ionicons from "@expo/vector-icons/Ionicons";
import { gifOriginUrl } from "@wave/db/schemas/catalog-gif";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { voiceTime } from "@wave/db/schemas/voice";
import {
	type QuickEmoji,
	quickEmojiChoices,
	useChatStore,
	useVoiceRecording,
} from "@wave/state";
import * as Crypto from "expo-crypto";
import { useIsFocused } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Keyboard,
	Platform,
	Pressable,
	TextInput,
	type TextInputInstance,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeInDown,
	FadeOutDown,
	interpolateColor,
	useAnimatedStyle,
	useDerivedValue,
	withTiming,
} from "react-native-reanimated";
import { IconButton } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import type { SheetAction } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNativeVoiceRecorder } from "@/hooks/useNativeVoiceRecorder";
import { useChatActivity } from "@/hooks/usePresence";
import { apiClient } from "@/lib/api-client";
import { useCallStore } from "@/lib/call-store";
import { useConversationColors } from "@/lib/chat-appearance";
import {
	flushChatDrafts,
	setChatDraft,
	useChatDrafts,
} from "@/lib/chat-drafts";
import { type PickedMedia, pickMedia } from "@/lib/chat-media";
import { createComposerSendGate } from "@/lib/composer-send-gate";
import { haptics } from "@/lib/haptics";
import { mediaLabel } from "@/lib/message-format";
import {
	discardFailure,
	retrySubmission,
	sendSubmission,
	useFailedSends,
} from "@/lib/message-outbox";
import { warmMicrophonePermission } from "@/lib/microphone-permission";
import { sendSticker } from "@/lib/stickers";
import { motion } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import ChatGallery from "./ChatGallery";
import DraftMedia from "./DraftMedia";
import ExpressionPicker from "./ExpressionPicker";
import { ScheduledList, SchedulePicker, scheduleLabel } from "./ScheduleSheet";
import StickerMaker from "./StickerMaker";
import VoicePlayer, { pausePlayingVoice, WaveBars } from "./VoicePlayer";
import WaveCamera from "./WaveCamera";

type MessageComposerProps = {
	userId: string;
	chatId: string;
	senderId: string;
	initialBlocked?: boolean;
	sendOnEnter?: boolean;
	quickEmoji: QuickEmoji | null;
	chatActions?: SheetAction[];
	gamePanelOpen?: boolean;
	onOpenExpressions?: () => void;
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

function ComposerAction({
	showSend,
	disabled,
	quickEmoji,
	onPress,
	onLongPress,
}: {
	showSend: boolean;
	disabled: boolean;
	quickEmoji: QuickEmoji | null;
	onPress: () => void;
	onLongPress?: () => void;
}) {
	const colors = useConversationColors();
	const active = useDerivedValue(() =>
		withTiming(showSend ? 1 : 0, motion.quick),
	);
	const style = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(
			active.value,
			[0, 1],
			[colors.accentSoft, colors.bubbleOwn],
		),
	}));
	const arrow = useAnimatedStyle(() => ({
		opacity: active.value,
		transform: [
			{ scale: 0.82 + active.value * 0.18 },
			{ rotate: `${(1 - active.value) * -18}deg` },
		],
	}));
	const emoji = useAnimatedStyle(() => ({
		opacity: 1 - active.value,
		transform: [{ scale: 1 - active.value * 0.18 }],
	}));
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityLabel={
				showSend || !quickEmoji
					? "Send message"
					: `Send ${quickEmojiChoices[quickEmoji].toLowerCase()} emoji`
			}
			accessibilityHint={
				onLongPress ? "Long press to choose when it sends" : undefined
			}
			accessibilityActions={
				onLongPress ? [{ name: "longpress", label: "Schedule" }] : undefined
			}
			onAccessibilityAction={(event) => {
				if (event.nativeEvent.actionName === "longpress") onLongPress?.();
			}}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			onLongPress={onLongPress}
			delayLongPress={380}
			scaleTo={0.91}
			style={{ opacity: disabled ? 0.4 : 1 }}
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
				<Animated.View
					accessible={false}
					style={[{ position: "absolute" }, arrow]}
				>
					<Ionicons
						name="arrow-up"
						size={22}
						color={colors.bubbleOwnForeground}
					/>
				</Animated.View>
				<Animated.View
					accessible={false}
					style={[{ position: "absolute" }, emoji]}
				>
					<Text style={{ fontSize: 23, lineHeight: 32 }}>{quickEmoji}</Text>
				</Animated.View>
			</Animated.View>
		</PressableScale>
	);
}

const MessageComposer = ({
	userId,
	chatId,
	senderId,
	initialBlocked = false,
	quickEmoji,
	chatActions,
	gamePanelOpen,
	onOpenExpressions,
	sendOnEnter = false,
}: MessageComposerProps) => {
	const colors = useConversationColors();
	const { width } = useWindowDimensions();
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

	const sendTyping = useCallback(
		(typing: boolean) => {
			void apiClient.message.typing.mutate({ chatId, typing }).catch(() => {});
		},
		[chatId],
	);
	const lastTyping = useRef(0);
	const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const [sendGate] = useState(createComposerSendGate);
	const normalDraft = useRef("");
	const inputRef = useRef<TextInputInstance>(null);
	const [inputFocused, setInputFocused] = useState(false);
	const selection = useRef<{ start: number; end: number } | null>(null);
	const stopTyping = () => {
		if (typingTimer.current) clearTimeout(typingTimer.current);
		if (lastTyping.current) sendTyping(false);
		lastTyping.current = 0;
	};
	useEffect(
		() => () => {
			if (typingTimer.current) clearTimeout(typingTimer.current);
			if (lastTyping.current) sendTyping(false);
			flushChatDrafts();
		},
		[sendTyping],
	);
	const [files, setFiles] = useState<PickedMedia[]>([]);
	const file = files[0] ?? null;
	const setFile = (media: PickedMedia | null) => setFiles(media ? [media] : []);
	const savedDraft = useChatDrafts((state) =>
		state.userId === userId && state.ready
			? (state.drafts[chatId] ?? "")
			: undefined,
	);
	const [content, setContent] = useState(savedDraft ?? "");
	const restoredDraft = useRef(savedDraft !== undefined);
	const savingSubmission = useRef(false);
	const [preparingVideo, setPreparingVideo] = useState(false);
	useEffect(() => {
		if (savedDraft === undefined || restoredDraft.current) return;
		restoredDraft.current = true;
		if (edit) normalDraft.current = savedDraft;
		else setContent(savedDraft);
	}, [savedDraft, edit]);
	const [isMultiline, setIsMultiline] = useState(false);
	const failed = useFailedSends(senderId);
	const [emojiOpen, setEmojiOpen] = useState(false);
	const [actionsOpen, setActionsOpen] = useState(false);
	useEffect(() => {
		if (gamePanelOpen) setEmojiOpen(false);
	}, [gamePanelOpen]);
	const [makingSticker, setMakingSticker] = useState<boolean | null>(null);
	const [scheduleDraft, setScheduleDraft] = useState<string | null>();
	const [scheduledOpen, setScheduledOpen] = useState<boolean | null>(null);
	const utils = trpc.useUtils();
	const scheduled = trpc.schedule.list.useQuery(
		{ chatId },
		{ staleTime: 60_000 },
	);
	const scheduledCount = scheduled.data?.length ?? 0;
	const scheduleMessage = trpc.schedule.create.useMutation({
		onSuccess: (saved, input) => {
			haptics.send();
			if (contentRef.current.trim() === input.content) {
				setChatDraft(userId, chatId, "");
				setContent("");
				setIsMultiline(false);
				stopTyping();
			}
			setScheduleDraft(null);
			void utils.schedule.list.invalidate({ chatId });
			toast.success("Scheduled", {
				description: scheduleLabel(new Date(saved.sendAt)),
			});
		},
		onError: (error) => toast.error(error.message),
	});
	const [picking, setPicking] = useState(false);
	const [gallery, setGallery] = useState<"library" | "gif" | null>(null);
	const pickerRequest = useRef<symbol | null>(null);
	const selectFile = (media: PickedMedia) => {
		sendGate.resetDraft();
		setFile(media);
	};
	const selectFiles = (medias: PickedMedia[]) => {
		sendGate.resetDraft();
		setFiles(medias);
	};
	const recordVoice = useNativeVoiceRecorder();
	const voice = useVoiceRecording(recordVoice, selectFile, toast.error);
	const cancelVoice = voice.cancel;
	const focused = useIsFocused();
	const usingCallMic = useCallStore(
		(state) =>
			state.current?.status === "connecting" ||
			state.current?.status === "active",
	);
	useEffect(() => {
		if (blocked || edit || !focused || usingCallMic) cancelVoice();
	}, [blocked, cancelVoice, edit, focused, usingCallMic]);
	const [cameraOpen, setCameraOpen] = useState(false);
	useEffect(() => {
		if (blocked || !focused) {
			setEmojiOpen(false);
			setActionsOpen(false);
		}
		if (blocked || edit || !focused) {
			setPicking(false);
			setGallery(null);
			setCameraOpen(false);
		}
		return () => {
			pickerRequest.current = null;
		};
	}, [blocked, edit, focused]);
	const recording = voice.state !== "idle";
	const closeExpressions = (next?: () => void) => {
		Keyboard.dismiss();
		setEmojiOpen(false);
		next?.();
	};
	useChatActivity(chatId, focused, voice.state === "recording");
	const openMedia = async (source: "library" | "gif") => {
		if (
			blocked ||
			edit ||
			recording ||
			(Platform.OS !== "web" && pickerRequest.current)
		)
			return;
		setActionsOpen(false);
		const request = Symbol();
		pickerRequest.current = request;
		if (Platform.OS !== "web") setPicking(true);
		inputRef.current?.blur();
		if (source !== "gif") setEmojiOpen(false);
		if (Platform.OS !== "web") {
			setGallery(source);
			return;
		}
		try {
			const result = await pickMedia(source === "gif");
			if (!result || pickerRequest.current !== request) return;
			if ("error" in result) {
				toast.error(result.error);
				return;
			}
			selectFiles(result.medias);
			setEmojiOpen(false);
		} catch {
			if (pickerRequest.current === request) {
				const label = source === "gif" ? "GIF library" : "photo library";
				toast.error(`Could not open the ${label}.`);
			}
		} finally {
			if (pickerRequest.current === request) {
				pickerRequest.current = null;
				setPicking(false);
			}
		}
	};
	const changeContent = (value: string) => {
		if (value === content) return;
		restoredDraft.current = true;
		if (!edit) setChatDraft(userId, chatId, value);
		setContent(value);
		if (!value.length) setIsMultiline(false);
		sendGate.resetDraft();
		if (!value.trim()) {
			stopTyping();
			return;
		}
		if (Date.now() - lastTyping.current > 2000) {
			sendTyping(true);
			lastTyping.current = Date.now();
		}
		if (typingTimer.current) clearTimeout(typingTimer.current);
		typingTimer.current = setTimeout(stopTyping, 3000);
	};
	const closeGallery = () => {
		pickerRequest.current = null;
		setPicking(false);
		setGallery(null);
	};
	const contentRef = useRef(content);
	contentRef.current = content;
	/**
	 * Focus the input *and* bring up the keyboard. Android won't show the IME for an
	 * input that's already focused, nor while the message-actions sheet still owns the
	 * window, so wait for that sheet to close and re-focus from scratch.
	 */
	const raiseKeyboard = useCallback(() => {
		const timer = setTimeout(() => {
			const input = inputRef.current;
			if (!input) return;
			if (input.isFocused()) input.blur();
			requestAnimationFrame(() => inputRef.current?.focus());
		}, 220);
		return () => clearTimeout(timer);
	}, []);
	const previousEdit = useRef<string | null>(null);
	const previousReply = useRef(reply?.id);
	const replyId = reply?.id;
	useEffect(() => {
		if (edit) {
			if (!previousEdit.current) normalDraft.current = contentRef.current;
			setContent(edit.content || "");
			setFiles([]);
			setActionsOpen(false);
			setEmojiOpen(false);
			selection.current = null;
			raiseKeyboard();
		} else if (previousEdit.current) {
			setContent(normalDraft.current);
			normalDraft.current = "";
			selection.current = null;
		}
		previousEdit.current = edit?.id ?? null;
		sendGate.resetDraft();
	}, [edit, sendGate, raiseKeyboard]);
	useEffect(() => {
		if (replyId !== previousReply.current) {
			previousReply.current = replyId;
			if (replyId) return raiseKeyboard();
		}
	}, [replyId, raiseKeyboard]);

	const hasDraft = !!content.trim() || !!file;
	const showSend = !!edit || hasDraft;
	const handleSubmit = async (
		action: "draft" | "emoji",
		note?: PickedMedia,
	) => {
		if (note) sendGate.resetDraft();
		if (
			savingSubmission.current ||
			blocked ||
			(recording && !note) ||
			picking ||
			(action === "draft" ? !hasDraft && !note : showSend || !quickEmoji) ||
			!sendGate.claim(action)
		)
			return;
		const items = (note ? [note] : files.length ? files : [null]).map(
			(entry, index) => ({
				id: Crypto.randomUUID(),
				chatId,
				senderId,
				text:
					index === 0
						? action === "draft"
							? content.trim()
							: (quickEmoji ?? "")
						: "",
				file: entry,
				reply: index === 0 ? (reply ?? null) : null,
				editId: edit?.id,
			}),
		);
		savingSubmission.current = true;
		if (files.some((entry) => entry.kind === "video")) setPreparingVideo(true);
		try {
			for (const item of items) await sendSubmission(item);
			stopTyping();
			setEmojiOpen(false);
			setFiles((current) => (current === files ? [] : current));
			if (contentRef.current === content && action === "draft") {
				if (!edit) setChatDraft(userId, chatId, "");
				setContent("");
				setIsMultiline(false);
			}
			const current = useChatStore.getState();
			if (edit && current.editDrafts[chatId]?.id === edit.id)
				current.setEditDraft(chatId, null);
			else if (reply && current.replyDrafts[chatId]?.id === reply.id)
				current.setReplyDraft(chatId, null);
			haptics.send();
		} catch {
			if (note) selectFile(note);
			toast.error(
				"Couldn’t save the message to the outbox. Free up storage and try again.",
			);
			sendGate.resetDraft();
		} finally {
			savingSubmission.current = false;
			setPreparingVideo(false);
		}
	};

	const canFinish = voice.state === "recording" || voice.state === "paused";
	const openCamera = () => {
		pausePlayingVoice();
		setActionsOpen(false);
		setEmojiOpen(false);
		Keyboard.dismiss();
		setCameraOpen(true);
	};
	const showCamera =
		Platform.OS !== "web" &&
		!edit &&
		!file &&
		!showSend &&
		(width >= 360 || !quickEmoji);
	const tools: SheetAction[] = [
		...(Platform.OS === "web" || showCamera
			? []
			: [
					{
						label: "Camera",
						icon: "camera-outline" as const,
						disabled: usingCallMic,
						onPress: openCamera,
					},
				]),
		{
			label: "Gallery",
			icon: "images-outline",
			onPress: () => void openMedia("library"),
		},
		...(chatActions ?? []),
	];
	const canSchedule =
		!blocked && !edit && !files.length && !recording && !!content.trim();
	const draft = edit || reply;
	return (
		<View
			style={{
				backgroundColor: colors.surface,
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
			{scheduledCount > 0 && !blocked && !edit && (
				<Animated.View
					entering={FadeInDown.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={FadeOutDown.duration(140)}
					style={{
						flexDirection: "row",
						paddingHorizontal: 12,
						paddingTop: 8,
					}}
				>
					<PressableScale
						accessibilityRole="button"
						accessibilityLabel={`${scheduledCount} scheduled ${scheduledCount === 1 ? "message" : "messages"}`}
						onPress={() => {
							haptics.tap();
							setScheduledOpen(true);
						}}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
							height: 30,
							paddingHorizontal: 12,
							borderRadius: 15,
							backgroundColor: colors.accentSoft,
						}}
					>
						<Ionicons name="time-outline" size={14} color={colors.accentInk} />
						<Text variant="meta" style={{ color: colors.accentInk }}>
							{scheduledCount} scheduled
						</Text>
						<Ionicons
							name="chevron-forward"
							size={12}
							color={colors.accentInk}
						/>
					</PressableScale>
				</Animated.View>
			)}
			{draft && (
				<Animated.View
					key={draft.id + (edit ? "edit" : "reply")}
					entering={FadeInDown.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={FadeOutDown.duration(140)}
				>
					<View className="mx-3 mt-2 flex-row items-center gap-3 rounded-md bg-raised py-2 pr-1 pl-3">
						<View
							className="h-9 w-[3px] rounded-full"
							style={{ backgroundColor: colors.accent }}
						/>
						<View className="flex-1">
							<Text variant="meta" style={{ color: colors.accentInk }}>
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
							onPress={() => {
								if (edit) useChatStore.getState().setEditDraft(chatId, null);
								else useChatStore.getState().setReplyDraft(chatId, null);
							}}
						/>
					</View>
				</Animated.View>
			)}
			{gallery && focused && !blocked && !edit && (
				<ChatGallery
					gifOnly={gallery === "gif"}
					multiple={gallery !== "gif"}
					onClose={closeGallery}
					onPick={(media) => {
						selectFile(media);
						setEmojiOpen(false);
						closeGallery();
					}}
					onPickMultiple={(medias) => {
						selectFiles(medias);
						setEmojiOpen(false);
						closeGallery();
					}}
				/>
			)}
			{cameraOpen && focused && !blocked && !edit && !usingCallMic && (
				<WaveCamera
					onClose={() => setCameraOpen(false)}
					onSend={async (media, caption) => {
						if (savingSubmission.current || blocked || edit || recording)
							throw new Error("This conversation isn’t ready to send.");
						savingSubmission.current = true;
						try {
							await sendSubmission({
								id: Crypto.randomUUID(),
								chatId,
								senderId,
								text: caption,
								file: media,
								reply: reply ?? null,
							});
							const store = useChatStore.getState();
							if (reply && store.replyDrafts[chatId]?.id === reply.id)
								store.setReplyDraft(chatId, null);
							haptics.send();
						} finally {
							savingSubmission.current = false;
						}
					}}
				/>
			)}
			{preparingVideo && (
				<View
					className="flex-row items-center gap-2 px-4 pt-2"
					accessibilityLiveRegion="polite"
				>
					<ActivityIndicator size="small" color={colors.accent} />
					<Text variant="caption" tone="muted">
						Preparing video…
					</Text>
				</View>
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
							<DraftMedia
								files={files}
								onEdit={(index, media) => {
									sendGate.resetDraft();
									setFiles((current) =>
										current.map((item, i) => (i === index ? media : item)),
									);
								}}
								onRemove={(index) => {
									sendGate.resetDraft();
									setFiles((current) => current.filter((_, i) => i !== index));
								}}
							/>
						)}
						<IconButton
							icon="close"
							size={18}
							tone="muted"
							label="Remove attachment"
							onPress={() => {
								sendGate.resetDraft();
								setFiles([]);
							}}
						/>
					</View>
				</Animated.View>
			)}
			{failed.map(({ draft, reason }) => (
				<View key={draft.id} className="flex-row items-center gap-2 px-4 pt-2">
					<Text
						variant="caption"
						tone="danger"
						className="flex-1"
						numberOfLines={2}
					>
						{draft.text || draft.file?.name} · {reason}
					</Text>
					<IconButton
						icon="refresh"
						label="Retry failed message"
						disabled={blocked}
						onPress={() => retrySubmission(draft)}
					/>
					<IconButton
						icon="close"
						label="Discard failed message"
						onPress={() => void discardFailure(draft)}
					/>
				</View>
			))}
			{actionsOpen && !blocked && !recording && !edit ? (
				<Animated.View entering={FadeIn.duration(140)}>
					<View className="mx-2.5 mb-1 flex-row flex-wrap gap-1 rounded-2xl border border-border bg-raised p-2">
						{tools.map((action) => (
							<Pressable
								key={action.label}
								accessibilityRole="button"
								disabled={action.disabled}
								style={{
									flexBasis: "30%",
									flexGrow: 1,
									opacity: action.disabled ? 0.4 : 1,
								}}
								className="min-h-12 items-center justify-center gap-1 rounded-xl px-1 py-1.5 active:bg-surface"
								onPress={() => {
									setActionsOpen(false);
									action.onPress();
								}}
							>
								<Ionicons
									name={action.icon}
									size={21}
									color={colors.accentInk}
								/>
								<Text variant="caption" className="text-center">
									{action.label}
								</Text>
							</Pressable>
						))}
					</View>
				</Animated.View>
			) : null}
			{emojiOpen && focused && !blocked && !recording && (
				<Animated.View entering={FadeIn.duration(130)}>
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
							closeExpressions(() => {
								requestAnimationFrame(() => {
									inputRef.current?.focus();
									inputRef.current?.setSelection(caret, caret);
								});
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
										closeExpressions();
									}
						}
						onLibrary={() => {
							if (Platform.OS === "web") void openMedia("gif");
							else closeExpressions(() => void openMedia("gif"));
						}}
						onSticker={
							edit
								? undefined
								: (sticker) => {
										if (blocked) return;
										closeExpressions();
										void sendSticker({
											chatId,
											senderId,
											sticker,
											reply: reply ?? null,
										});
									}
						}
						onNewSticker={
							edit
								? undefined
								: () => closeExpressions(() => setMakingSticker(true))
						}
					/>
				</Animated.View>
			)}
			{recording ? (
				<View className="flex-row items-center gap-2 px-3 py-2">
					<IconButton
						icon="trash-outline"
						label="Discard recording"
						disabled={voice.state === "stopping"}
						onPress={voice.cancel}
					/>
					{canFinish ? (
						<View className="flex-1 flex-row items-center gap-3">
							<Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
								{voiceTime(voice.meter.seconds)}
							</Text>
							<View className="flex-1">
								<WaveBars
									levels={voice.meter.levels}
									progress={1}
									color={
										voice.state === "paused" ? colors.muted : colors.danger
									}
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
								? "Preparing microphone…"
								: "Finishing recording…"}
						</Text>
					)}
					<PressableScale
						accessibilityRole="button"
						accessibilityLabel={
							voice.state === "paused" ? "Resume recording" : "Pause recording"
						}
						disabled={!canFinish}
						onPress={voice.togglePause}
						style={{ opacity: canFinish ? 1 : 0.35 }}
					>
						<View className="h-11 w-11 items-center justify-center">
							<Ionicons
								name={voice.state === "paused" ? "play" : "pause"}
								size={23}
								color={colors.foreground}
							/>
						</View>
					</PressableScale>
					<PressableScale
						accessibilityRole="button"
						accessibilityLabel="Send voice message"
						disabled={!canFinish}
						onPress={() =>
							void voice.stop((note) => handleSubmit("draft", note))
						}
						style={{ opacity: canFinish ? 1 : 0.35 }}
					>
						<View
							className="h-12 w-12 items-center justify-center rounded-full"
							style={{ backgroundColor: colors.bubbleOwn }}
						>
							<Ionicons
								name="send"
								size={21}
								color={colors.bubbleOwnForeground}
							/>
						</View>
					</PressableScale>
				</View>
			) : (
				<View className="flex-row items-center gap-0.5 px-2 py-2">
					{!edit && (
						<PressableScale
							accessibilityRole="button"
							accessibilityLabel={
								actionsOpen ? "Close chat tools" : "Open chat tools"
							}
							accessibilityState={{ expanded: actionsOpen }}
							disabled={blocked || picking}
							onPress={() => {
								haptics.tap();
								setEmojiOpen(false);
								Keyboard.dismiss();
								setActionsOpen((open) => !open);
							}}
						>
							<View className="h-12 w-12 items-center justify-center rounded-full bg-raised">
								<Ionicons
									name={actionsOpen ? "close" : "add"}
									size={27}
									color={colors.foreground}
								/>
							</View>
						</PressableScale>
					)}
					<View
						className={`flex-1 flex-row items-end border bg-background pl-3.5 ${isMultiline ? "rounded-2xl" : "rounded-[22px]"}`}
						style={{
							borderColor: inputFocused ? colors.accent : colors.border,
						}}
					>
						<TextInput
							ref={inputRef}
							nativeID={`message-input:${chatId}`}
							accessibilityLabel="Message"
							value={content}
							onChangeText={changeContent}
							onContentSizeChange={(event) => {
								const nextMultiline = event.nativeEvent.contentSize.height > 48;
								if (nextMultiline !== isMultiline)
									setIsMultiline(nextMultiline);
							}}
							onSelectionChange={(event) => {
								selection.current = event.nativeEvent.selection;
							}}
							onFocus={() => {
								setActionsOpen(false);
								setInputFocused(true);
								setEmojiOpen(false);
							}}
							onBlur={() => {
								setInputFocused(false);
								stopTyping();
								flushChatDrafts();
							}}
							editable={!blocked}
							submitBehavior={sendOnEnter ? "submit" : "newline"}
							returnKeyType={sendOnEnter ? "send" : "default"}
							onSubmitEditing={
								sendOnEnter ? () => void handleSubmit("draft") : undefined
							}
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
							textAlignVertical={isMultiline ? "top" : "center"}
							className="flex-1 font-sans text-base text-foreground"
							style={{
								minHeight: 42,
								maxHeight: 164,
								lineHeight: 22,
								paddingTop: 10,
								paddingBottom: 10,
								paddingRight: 4,
								includeFontPadding: false,
							}}
						/>
						<View className="pb-0.5">
							<IconButton
								icon={emojiOpen ? "happy" : "happy-outline"}
								label={
									emojiOpen
										? "Close emoji and GIF picker"
										: "Open emoji and GIF picker"
								}
								tone={emojiOpen ? "accent" : "default"}
								disabled={blocked}
								onPress={() => {
									haptics.tap();
									setActionsOpen(false);
									if (emojiOpen) closeExpressions();
									else {
										onOpenExpressions?.();
										Keyboard.dismiss();
										setEmojiOpen(true);
									}
								}}
							/>
						</View>
					</View>
					{showCamera && (
						<IconButton
							icon="camera-outline"
							label="Open Wave camera"
							size={24}
							disabled={blocked || picking || usingCallMic}
							onPress={openCamera}
						/>
					)}
					{!edit && !file && (
						<PressableScale
							accessibilityRole="button"
							accessibilityLabel="Record voice message"
							accessibilityHint="Tap to record a voice message"
							disabled={blocked || picking || usingCallMic}
							style={{ opacity: blocked || picking || usingCallMic ? 0.4 : 1 }}
							onPressIn={
								Platform.OS === "web" ? undefined : warmMicrophonePermission
							}
							onPress={() => {
								if (savingSubmission.current) return;
								setActionsOpen(false);
								setEmojiOpen(false);
								inputRef.current?.blur();
								pausePlayingVoice();
								void voice.start();
							}}
						>
							<View className="h-11 w-11 items-center justify-center">
								<Ionicons
									name="mic-outline"
									size={24}
									color={colors.foreground}
								/>
							</View>
						</PressableScale>
					)}
					{(showSend || quickEmoji) && (
						<View>
							<ComposerAction
								showSend={showSend || !quickEmoji}
								disabled={
									blocked || picking || ((!!edit || !quickEmoji) && !hasDraft)
								}
								quickEmoji={quickEmoji}
								onPress={() => void handleSubmit(showSend ? "draft" : "emoji")}
								onLongPress={
									canSchedule
										? () => {
												haptics.lift();
												Keyboard.dismiss();
												setScheduleDraft(content.trim());
											}
										: undefined
								}
							/>
						</View>
					)}
				</View>
			)}
			{makingSticker !== null && (
				<StickerMaker
					visible={makingSticker}
					onClose={() => setMakingSticker(false)}
				/>
			)}
			{scheduleDraft !== undefined && (
				<SchedulePicker
					visible={scheduleDraft !== null}
					title="Send later"
					pending={scheduleMessage.isPending}
					confirmLabel={(date) => `Schedule for ${scheduleLabel(date)}`}
					onConfirm={(date) => {
						if (!scheduleDraft || scheduleMessage.isPending) return;
						scheduleMessage.mutate({
							chatId,
							clientMessageId: Crypto.randomUUID(),
							content: scheduleDraft,
							sendAt: date.toISOString(),
						});
					}}
					onClose={() => setScheduleDraft(null)}
				/>
			)}
			{scheduledOpen !== null && (
				<ScheduledList
					chatId={chatId}
					visible={scheduledOpen}
					onClose={() => setScheduledOpen(false)}
				/>
			)}
		</View>
	);
};

export default memo(MessageComposer);
