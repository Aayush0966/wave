import { MAX_MESSAGE_LENGTH } from "@wave/db/schemas/message.schemas";
import { useChatStore } from "@wave/state";
import { useEvent } from "expo";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import {
	Asset,
	getPermissionsAsync,
	requestPermissionsAsync,
} from "expo-media-library";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useVideoPlayer, type VideoSource, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Keyboard,
	KeyboardAvoidingView,
	Platform,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { useVideoSource } from "@/hooks/useVideoSource";
import { authClient } from "@/lib/auth-client";
import { mediaSource, videoPlaybackUri } from "@/lib/chat-media";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { haptics } from "@/lib/haptics";
import { sendSubmission } from "@/lib/message-outbox";
import { motion } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

function Video({
	url,
	onRetry,
	startAt,
}: {
	url: string;
	onRetry: () => void;
	startAt: number;
}) {
	const { source, failed } = useVideoSource(url);
	if (failed) return <VideoFailure onRetry={onRetry} />;
	if (!source) return <ActivityIndicator className="flex-1" color="white" />;
	return <PlayingVideo source={source} onRetry={onRetry} startAt={startAt} />;
}

function VideoFailure({ onRetry }: { onRetry: () => void }) {
	return (
		<View className="flex-1 justify-center bg-background">
			<EmptyState icon="alert-circle-outline" title="Couldn’t play this video">
				<Button label="Retry" onPress={onRetry} />
			</EmptyState>
		</View>
	);
}

function PlayingVideo({
	source,
	onRetry,
	startAt,
}: {
	source: VideoSource;
	onRetry: () => void;
	startAt: number;
}) {
	const player = useVideoPlayer(source);
	const { status } = useEvent(player, "statusChange", {
		status: player.status,
	});
	const started = useRef(false);
	useEffect(() => {
		if (status !== "readyToPlay" || started.current) return;
		started.current = true;
		if (startAt > 0 && startAt < player.duration) player.currentTime = startAt;
		player.play();
	}, [player, startAt, status]);
	if (status === "error") return <VideoFailure onRetry={onRetry} />;
	return (
		<VideoView
			player={player}
			nativeControls
			contentFit="contain"
			accessibilityLabel="Shared video"
			style={{ flex: 1 }}
		/>
	);
}

function VideoReply({
	chatId,
	messageId,
}: {
	chatId: string;
	messageId: string;
}) {
	const userId = authClient.useSession().data?.user.id;
	const inbox = useChatStore((state) =>
		state.chats.find((chat) => chat.id === chatId),
	);
	const chat = trpc.chat.getChatById.useQuery(
		{ chatId },
		{
			...chatRoomCache,
			enabled: !!userId && !inbox,
			meta: { showErrorToast: false },
		},
	);
	const senderId =
		inbox?.participantId ??
		chat.data?.chatParticipants.find(
			(participant) => participant.user.id === userId,
		)?.id;
	const blocked = inbox?.isBlocked ?? chat.data?.isBlocked;
	const [draft, setDraft] = useState("");
	const [sending, setSending] = useState(false);
	const inFlight = useRef(false);
	const send = async () => {
		const text = draft.trim();
		if (!userId || !senderId || !text || blocked || inFlight.current) return;
		inFlight.current = true;
		setSending(true);
		try {
			await sendSubmission({
				id: randomUUID(),
				chatId,
				senderId,
				text,
				file: null,
				reply: null,
				replyToId: messageId,
			});
			setDraft("");
			Keyboard.dismiss();
			haptics.send();
			toast.success("Reply queued");
		} catch {
			toast.error("Couldn’t queue your reply. Try again.");
		} finally {
			inFlight.current = false;
			setSending(false);
		}
	};
	return (
		<View className="mx-3 mt-2 min-h-12 flex-row items-center rounded-3xl bg-[#25252A] pr-1 pl-4">
			<TextInput
				accessibilityLabel="Reply to video"
				placeholder={blocked ? "Messaging unavailable" : "Reply to video…"}
				placeholderTextColor="#B6B6BE"
				value={draft}
				onChangeText={setDraft}
				editable={!!senderId && !blocked && !sending}
				maxLength={MAX_MESSAGE_LENGTH}
				returnKeyType="send"
				onSubmitEditing={() => void send()}
				style={{ flex: 1, minHeight: 46, color: "white", fontSize: 16 }}
			/>
			<IconButton
				icon="send"
				label="Send reply"
				tone="onMedia"
				disabled={!senderId || blocked || sending || !draft.trim()}
				onPress={() => void send()}
			/>
		</View>
	);
}

function VideoViewer({
	url,
	startAt,
	chatId,
	messageId,
	onClose,
}: {
	url: string;
	startAt: number;
	chatId?: string;
	messageId?: string;
	onClose: () => void;
}) {
	const insets = useSafeAreaInsets();
	const [attempt, setAttempt] = useState(0);
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState(false);
	const savingNow = useRef(false);
	const download = useRef<AbortController | null>(null);
	useEffect(() => () => download.current?.abort(), []);
	const save = async () => {
		if (savingNow.current || saved) return;
		savingNow.current = true;
		setSaving(true);
		const controller = new AbortController();
		download.current = controller;
		const ext = /\.(mp4|mov|webm)$/i.exec(url)?.[1] ?? "mp4";
		const file = new File(Paths.cache, `Wave-${randomUUID()}.${ext}`);
		try {
			if (
				Platform.OS === "ios" ||
				(Platform.OS === "android" && Number(Platform.Version) < 30)
			) {
				let permission = await getPermissionsAsync(true, ["video"]);
				if (!permission.granted && permission.canAskAgain)
					permission = await requestPermissionsAsync(true, ["video"]);
				if (!permission.granted) throw new Error("Library permission denied");
			}
			const source = await videoPlaybackUri(url, controller.signal);
			await File.downloadFileAsync(source.uri, file, {
				headers: "headers" in source ? source.headers : undefined,
				signal: controller.signal,
			});
			if (controller.signal.aborted) return;
			await Asset.create(file.uri);
			setSaved(true);
			toast.success("Video saved to your gallery");
		} catch {
			if (!controller.signal.aborted)
				toast.error("Couldn’t save the video. Try again.");
		} finally {
			if (file.exists) file.delete();
			if (!controller.signal.aborted) setSaving(false);
			download.current = null;
			savingNow.current = false;
		}
	};
	return (
		<KeyboardAvoidingView
			behavior={Platform.OS === "ios" ? "padding" : undefined}
			style={{
				flex: 1,
				backgroundColor: "#0B0B0D",
				paddingTop: insets.top,
				paddingBottom: Math.max(8, insets.bottom),
			}}
		>
			<StatusBar style="light" />
			<View className="flex-row items-center justify-between px-3">
				<IconButton
					icon="close"
					label="Close"
					tone="onMedia"
					onPress={onClose}
				/>
				{Platform.OS !== "web" && (
					<View className="min-h-11 min-w-11 items-center justify-center">
						{saving ? (
							<ActivityIndicator
								accessibilityLabel="Saving video"
								color="white"
							/>
						) : (
							<IconButton
								icon={saved ? "checkmark" : "download-outline"}
								label={saved ? "Video saved" : "Save video"}
								tone="onMedia"
								disabled={saved}
								onPress={() => void save()}
							/>
						)}
					</View>
				)}
			</View>
			<Video
				key={attempt}
				url={url}
				startAt={startAt}
				onRetry={() => setAttempt((prev) => prev + 1)}
			/>
			{chatId && messageId && (
				<VideoReply chatId={chatId} messageId={messageId} />
			)}
		</KeyboardAvoidingView>
	);
}

/** Full-screen viewer: pinch or double-tap to zoom, drag down to close. */
export default function MediaScreen() {
	const { url, kind, chatId, messageId, startAt } = useLocalSearchParams<{
		url: string;
		kind: string;
		chatId?: string;
		messageId?: string;
		startAt?: string;
	}>();
	const insets = useSafeAreaInsets();
	const { height } = useWindowDimensions();
	const scale = useSharedValue(1);
	const savedScale = useSharedValue(1);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const dim = useSharedValue(1);

	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const retry = () => {
		setFailed(false);
		setAttempt((value) => value + 1);
	};
	const close = () =>
		router.canGoBack() ? router.back() : router.replace("/");
	const pinch = Gesture.Pinch()
		.onUpdate((event) => {
			scale.value = Math.max(1, Math.min(4, savedScale.value * event.scale));
		})
		.onEnd(() => {
			if (scale.value <= 1.02) {
				scale.value = withTiming(1, motion.quick);
				savedScale.value = 1;
				x.value = withTiming(0, motion.quick);
				y.value = withTiming(0, motion.quick);
			} else {
				savedScale.value = scale.value;
			}
		});
	const pan = Gesture.Pan()
		.onChange((event) => {
			x.value += event.changeX;
			y.value += event.changeY;
			if (scale.value <= 1)
				dim.value = Math.max(0.3, 1 - Math.abs(y.value) / height);
		})
		.onEnd((event) => {
			if (
				scale.value <= 1 &&
				(Math.abs(y.value) > 120 || Math.abs(event.velocityY) > 1000)
			) {
				dim.value = withTiming(0, { duration: 160 });
				y.value = withTiming(
					Math.sign(y.value || 1) * height,
					{ duration: 180 },
					(done) => {
						if (done) runOnJS(close)();
					},
				);
				return;
			}
			if (scale.value <= 1) {
				x.value = withTiming(0, motion.quick);
				y.value = withTiming(0, motion.quick);
				dim.value = withTiming(1);
			}
		});
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.onEnd(() => {
			const zoomed = scale.value > 1;
			scale.value = withTiming(zoomed ? 1 : 2.5, motion.standard);
			savedScale.value = zoomed ? 1 : 2.5;
			if (zoomed) {
				x.value = withTiming(0, motion.standard);
				y.value = withTiming(0, motion.standard);
			}
		});
	const gestures = Gesture.Simultaneous(pinch, pan, doubleTap);

	const backdrop = useAnimatedStyle(() => ({ opacity: dim.value }));
	const content = useAnimatedStyle(() => ({
		transform: [
			{ translateX: x.value },
			{ translateY: y.value },
			{ scale: scale.value },
		],
	}));

	if (typeof url !== "string" || !url || failed)
		return (
			<View className="flex-1 justify-center bg-background">
				<EmptyState
					icon="image-outline"
					title={
						failed
							? "Couldn’t load this image."
							: "This attachment is unavailable."
					}
				>
					<View className="flex-row gap-2">
						{failed && <Button label="Retry" onPress={retry} />}
						<Button label="Close" variant="secondary" onPress={close} />
					</View>
				</EmptyState>
			</View>
		);
	if (kind === "video")
		return (
			<VideoViewer
				key={url}
				url={url}
				startAt={Number(startAt) || 0}
				chatId={chatId}
				messageId={messageId}
				onClose={close}
			/>
		);
	return (
		<View className="flex-1">
			<Animated.View
				style={[
					{ position: "absolute", inset: 0, backgroundColor: "#000" },
					backdrop,
				]}
			/>
			<GestureDetector gesture={gestures}>
				<Animated.View style={[{ flex: 1 }, content]}>
					<Image
						key={attempt}
						onError={() => setFailed(true)}
						source={mediaSource(url)}
						contentFit="contain"
						accessibilityLabel="Shared image"
						style={{ flex: 1 }}
					/>
				</Animated.View>
			</GestureDetector>
			<View style={{ position: "absolute", top: insets.top + 8, right: 12 }}>
				<View className="rounded-full bg-black/50">
					<IconButton
						icon="close"
						label="Close"
						tone="onMedia"
						onPress={close}
					/>
				</View>
			</View>
		</View>
	);
}
