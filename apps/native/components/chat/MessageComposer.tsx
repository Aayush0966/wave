import { Ionicons } from "@expo/vector-icons";
import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { useChatStore } from "@wave/state";
import * as Crypto from "expo-crypto";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	TextInput,
	type TextInputInstance,
	View,
} from "react-native";
import Animated, {
	FadeInDown,
	FadeOutDown,
	interpolateColor,
	LinearTransition,
	useAnimatedStyle,
	useDerivedValue,
	withSpring,
} from "react-native-reanimated";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { type PickedMedia, pickMedia, uploadMedia } from "@/lib/chat-media";
import { deserializeMessage } from "@/lib/deserialize-message";
import { haptics } from "@/lib/haptics";
import { mediaLabel } from "@/lib/message-format";
import { springs, useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

type MessageComposerProps = {
	chatId: string;
	senderId: string;
	initialBlocked?: boolean;
};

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
		withSpring(ready || sending ? 1 : 0, springs.snappy),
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
			inputRef.current?.focus();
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
			if (replyId) inputRef.current?.focus();
		}
	}, [replyId]);

	const handleSubmit = async () => {
		if (blocked || sendingRef.current || (!content.trim() && !file)) return;
		sendingRef.current = true;
		const submittedContent = content;
		setSending(true);
		setError(null);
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
			layout={LinearTransition.springify().damping(20)}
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
					entering={FadeInDown.springify().damping(18)}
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
					entering={FadeInDown.springify().damping(18)}
					exiting={FadeOutDown.duration(140)}
				>
					<View className="mx-3 mt-2 flex-row items-center gap-3 rounded-md bg-raised p-2">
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
								{file.kind === "video" ? "Video" : "Photo"} ready to send
							</Text>
							<Text variant="caption" tone="muted">
								Add a caption below, or send it as is.
							</Text>
						</View>
						<IconButton
							icon="close"
							size={18}
							tone="muted"
							label="Remove attachment"
							disabled={sending}
							onPress={() => setFile(null)}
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
						{error} Your draft is kept; send again to retry.
					</Text>
				</Animated.View>
			)}
			<View className="flex-row items-end gap-2 px-2.5 py-2">
				<IconButton
					icon="add"
					label="Share photo or video"
					filled
					disabled={sending || blocked || !!edit}
					onPress={() =>
						void pickMedia().then((result) => {
							if (!result) return;
							if ("error" in result) {
								toast.error(result.error);
								return;
							}
							sendKey.current = null;
							setFile(result.media);
							setError(null);
						})
					}
				/>
				<View className="min-h-11 flex-1 justify-center rounded-[22px] bg-raised px-4">
					<TextInput
						ref={inputRef}
						accessibilityLabel="Message"
						value={content}
						onChangeText={(value) => {
							setContent(value);
							sendKey.current = null;
							if (value.trim()) {
								if (Date.now() - lastTyping.current > 2000) {
									typingSend.current({ chatId, typing: true });
									lastTyping.current = Date.now();
								}
								if (typingTimer.current) clearTimeout(typingTimer.current);
								typingTimer.current = setTimeout(stopTyping, 3000);
							} else stopTyping();
						}}
						onBlur={stopTyping}
						editable={!blocked}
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
						className="py-2.5 font-sans text-base text-foreground"
						style={{ maxHeight: 132 }}
					/>
				</View>
				<SendButton
					ready={!blocked && !sending && (!!content.trim() || !!file)}
					sending={sending}
					onPress={() => void handleSubmit()}
				/>
			</View>
		</Animated.View>
	);
};

export default MessageComposer;
