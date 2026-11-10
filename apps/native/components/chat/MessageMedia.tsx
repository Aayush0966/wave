import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { gifCredit } from "@wave/db/schemas/catalog-gif";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useVideoPlayer, type VideoSource, VideoView } from "expo-video";
import { useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Linking,
	Pressable,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useVideoSource } from "@/hooks/useVideoSource";
import { useVideoThumbnail } from "@/hooks/useVideoThumbnail";
import { mediaSource } from "@/lib/chat-media";
import { MESSAGE_LONG_PRESS_MS } from "@/lib/message-format";
import { pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";
import { afterFirstFrame, startStreaming } from "@/lib/video-buffer";
import VoicePlayer from "./VoicePlayer";

const MAX_WIDTH = 248;
const imageRatios = new Map<string, number>();

function rememberImageRatio(url: string, width: number, height: number) {
	const ratio = width > 0 && height > 0 ? width / height : 4 / 3;
	imageRatios.delete(url);
	imageRatios.set(url, ratio);
	if (imageRatios.size > 200) {
		const oldest = imageRatios.keys().next().value;
		if (oldest !== undefined) imageRatios.delete(oldest);
	}
	return ratio;
}

function SharedImage({
	url,
	chatId,
	messageId,
	alt,
	pending,
	onLongPress,
}: {
	url: string;
	alt: string;
	chatId?: string;
	messageId?: string;
	pending: boolean;
	onLongPress?: () => void;
}) {
	const { colors } = useTheme();
	const window = useWindowDimensions();
	// Fit the actual image, including tall screenshots, within the chat viewport.
	const [ratio, setRatio] = useState(() => imageRatios.get(url) ?? 4 / 3);
	const isGif = !!gifCredit(url) || /\.gif(?:$|[?#])/i.test(url);
	const maxWidth = Math.min(isGif ? 310 : MAX_WIDTH, window.width * 0.8 - 24);
	const maxHeight = Math.min(344, window.height * 0.48);
	const width = Math.min(maxWidth, maxHeight * ratio);
	const height = width / ratio;
	const [failedUrl, setFailedUrl] = useState<string>();
	const [attempt, setAttempt] = useState(0);
	const preview = useRef(pending ? url : undefined).current;
	const failed = failedUrl === url;
	const remote = pending ? null : mediaSource(url);
	const cookie = remote?.headers.Cookie;
	const uri = remote?.uri ?? preview ?? url;
	const source = useMemo(
		() =>
			pending || (failed && preview)
				? { uri: preview ?? url }
				: { uri, headers: cookie ? { Cookie: cookie } : undefined },
		[cookie, failed, pending, preview, uri, url],
	);
	const placeholder = useMemo(
		() => (!pending && preview ? { uri: preview } : undefined),
		[pending, preview],
	);
	const credit = pending ? null : gifCredit(url);
	return (
		<>
			<Pressable
				style={{ width, height, borderRadius: 14, overflow: "hidden" }}
				accessibilityRole={pending ? "image" : "imagebutton"}
				accessibilityHint={
					pending ? undefined : "Long press for message options."
				}
				delayLongPress={MESSAGE_LONG_PRESS_MS}
				disabled={pending}
				onLongPress={pending ? undefined : onLongPress}
				accessibilityLabel={
					pending
						? `${alt}. Sending`
						: failed
							? "Retry loading image"
							: `${alt}. Opens full screen`
				}
				onPress={() => {
					if (failed) {
						setFailedUrl(undefined);
						setAttempt((value) => value + 1);
						return;
					}
					pushOnce(`media:${url}`, () =>
						router.push({
							pathname: "/media",
							params: { url, kind: "image", chatId, messageId },
						}),
					);
				}}
			>
				{failed && (!preview || pending) ? (
					<View
						className="items-center justify-center rounded-md bg-raised"
						style={{ width, height }}
					>
						<Ionicons name="refresh-outline" size={24} color={colors.subtle} />
					</View>
				) : (
					<Image
						key={attempt}
						source={source}
						placeholder={placeholder}
						accessibilityLabel={alt}
						contentFit="contain"
						placeholderContentFit="contain"
						cachePolicy={pending ? "memory" : "memory-disk"}
						onLoad={(event) =>
							setRatio(
								rememberImageRatio(
									url,
									event.source.width,
									event.source.height,
								),
							)
						}
						onError={() => setFailedUrl(url)}
						style={{ width, height, backgroundColor: colors.raised }}
					/>
				)}
				{pending && (
					<Animated.View
						pointerEvents="none"
						exiting={FadeOut.duration(180)}
						className="absolute inset-0 items-center justify-center rounded-md bg-black/25"
					>
						<View className="flex-row items-center gap-2 rounded-full bg-black/70 px-3 py-2">
							<ActivityIndicator size="small" color="#fff" />
							<Text variant="meta" style={{ color: "#fff" }}>
								Sending…
							</Text>
						</View>
					</Animated.View>
				)}
			</Pressable>
			{credit && (
				<Text
					accessibilityRole="link"
					onPress={() => void Linking.openURL(credit.url)}
					variant="meta"
					tone="muted"
					className="self-start rounded-lg bg-raised px-2 py-1"
				>
					{credit.label}
				</Text>
			)}
		</>
	);
}

/**
 * useIsFocused() throws "Couldn't find a navigation object" when the
 * component renders without a NavigationContainer (a video message can
 * mount while the navigator isn't ready). Treat that as focused so the
 * chat never crashes for it — thumbnails just load.
 */
function useIsFocusedSafe(): boolean {
	try {
		return useIsFocused();
	} catch {
		return true;
	}
}

const videoSize = { width: MAX_WIDTH, height: (MAX_WIDTH * 9) / 16 };

function SharedVideo({
	url,
	pending,
	messageId,
	chatId,
	onLongPress,
}: {
	url: string;
	pending: boolean;
	messageId?: string;
	chatId?: string;
	onLongPress?: () => void;
}) {
	const [inline, setInline] = useState(false);
	const focused = useIsFocusedSafe();
	const thumbnail = useVideoThumbnail(url, pending, !inline && focused);
	const openViewer = (time = 0) => {
		setInline(false);
		pushOnce(`media:${url}`, () =>
			router.push({
				pathname: "/media",
				params: {
					url,
					kind: "video",
					chatId,
					messageId,
					startAt: String(time),
				},
			}),
		);
	};

	return (
		<View className="overflow-hidden rounded-md bg-raised" style={videoSize}>
			{thumbnail && (
				<Image
					source={thumbnail}
					contentFit="cover"
					style={{ position: "absolute", inset: 0 }}
				/>
			)}
			{inline && focused ? (
				<VideoPlayback url={url} openViewer={openViewer} />
			) : pending ? (
				<View className="flex-1 items-center justify-center">
					<View className="flex-row items-center gap-2 rounded-full bg-black/70 px-3 py-2">
						<ActivityIndicator size="small" color="white" />
						<Text variant="meta" style={{ color: "white" }}>
							Sending video…
						</Text>
					</View>
				</View>
			) : (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Play shared video"
					onLongPress={onLongPress}
					delayLongPress={MESSAGE_LONG_PRESS_MS}
					onPress={() => setInline(true)}
					className="flex-1 items-center justify-center"
				>
					<View className="h-12 w-12 items-center justify-center rounded-full bg-black/65">
						<Ionicons name="play" size={23} color="white" />
					</View>
				</Pressable>
			)}
		</View>
	);
}

function VideoPlayback({
	url,
	openViewer,
}: {
	url: string;
	openViewer: (time?: number) => void;
}) {
	const { source, failed } = useVideoSource(url);
	return source ? (
		<PlayingVideo source={source} openViewer={openViewer} />
	) : (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Open full video viewer"
			onPress={() => openViewer()}
			className="flex-1 items-center justify-center bg-black/45"
		>
			{failed ? (
				<Text variant="label" style={{ color: "white" }}>
					Retry video
				</Text>
			) : (
				<ActivityIndicator color="white" />
			)}
		</Pressable>
	);
}

function PlayingVideo({
	source,
	openViewer,
}: {
	source: VideoSource;
	openViewer: (time: number) => void;
}) {
	const player = useVideoPlayer(source, (video) => {
		startStreaming(video);
		video.play();
	});
	return (
		<>
			<VideoView
				onFirstFrameRender={() => afterFirstFrame(player)}
				player={player}
				nativeControls={false}
				surfaceType="textureView"
				contentFit="cover"
				style={videoSize}
			/>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Open full video viewer"
				onPress={() => openViewer(player.currentTime)}
				className="absolute inset-0 items-end justify-end p-2"
			>
				<View className="h-10 w-10 items-center justify-center rounded-full bg-black/65">
					<Ionicons name="expand-outline" size={20} color="white" />
				</View>
			</Pressable>
		</>
	);
}

export default function MessageMedia({
	onImageLongPress,
	attachments,
	kind,
	alt,
	pending = false,
	clientMessageId,
	messageId,
	chatId,
	foreground,
	alignEnd,
}: {
	onImageLongPress?: () => void;
	attachments: {
		id: string;
		attachmentUrl: string;
		waveform?: number[];
		durationMs?: number | null;
	}[];
	kind: "IMAGE" | "VIDEO" | "TEXT" | "ATTACHMENT" | "AUDIO";
	alt: string;
	pending?: boolean;
	clientMessageId?: string | null;
	messageId?: string;
	chatId?: string;
	foreground?: string;
	alignEnd?: boolean;
}) {
	if (!attachments.length) return null;
	return (
		<View
			className="gap-1"
			style={{ alignItems: alignEnd ? "flex-end" : "flex-start" }}
		>
			{attachments.map((attachment, index) =>
				kind === "AUDIO" ? (
					<VoicePlayer
						key={attachment.id}
						source={mediaSource(attachment.attachmentUrl)}
						foreground={foreground}
						waveform={attachment.waveform}
						durationMs={attachment.durationMs}
					/>
				) : kind === "VIDEO" ? (
					<SharedVideo
						key={attachment.id}
						url={attachment.attachmentUrl}
						pending={pending}
						messageId={messageId}
						chatId={chatId}
						onLongPress={onImageLongPress}
					/>
				) : (
					<SharedImage
						key={
							index === 0 && clientMessageId ? clientMessageId : attachment.id
						}
						url={attachment.attachmentUrl}
						alt={alt}
						chatId={chatId}
						messageId={messageId}
						pending={pending}
						onLongPress={onImageLongPress}
					/>
				),
			)}
		</View>
	);
}
