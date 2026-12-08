import Ionicons from "@expo/vector-icons/Ionicons";
import { gifCredit } from "@wave/db/schemas/catalog-gif";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useVideoPlayer, type VideoSource, VideoView } from "expo-video";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useVideoSource } from "@/hooks/useVideoSource";
import { mediaSource } from "@/lib/chat-media";
import { MESSAGE_LONG_PRESS_MS } from "@/lib/message-format";
import { pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";
import VoicePlayer from "./VoicePlayer";

const MAX_WIDTH = 248;
const imageRatios = new Map<string, number>();

function rememberImageRatio(url: string, width: number, height: number) {
	const ratio = Math.min(2, Math.max(0.6, width / height || 4 / 3));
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
	alt,
	pending,
	onLongPress,
}: {
	url: string;
	alt: string;
	pending: boolean;
	onLongPress?: () => void;
}) {
	const { colors } = useTheme();
	// Unknown until the image loads; a 4:3 frame keeps the bubble stable meanwhile.
	const [ratio, setRatio] = useState(() => imageRatios.get(url) ?? 4 / 3);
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
						router.push({ pathname: "/media", params: { url, kind: "image" } }),
					);
				}}
			>
				{failed && (!preview || pending) ? (
					<View
						className="items-center justify-center rounded-md bg-raised"
						style={{ width: MAX_WIDTH, height: MAX_WIDTH / ratio }}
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
						style={{
							width: MAX_WIDTH,
							height: MAX_WIDTH / ratio,
							borderRadius: 14,
							backgroundColor: colors.raised,
						}}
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
					className="px-1 pt-1"
				>
					{credit.label}
				</Text>
			)}
		</>
	);
}

function SharedVideo({ url, pending }: { url: string; pending: boolean }) {
	const [opened, setOpened] = useState(false);
	if (!opened)
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Play shared video"
				onPress={() => setOpened(true)}
				className="items-center justify-center rounded-md bg-black"
				style={{ width: MAX_WIDTH, height: (MAX_WIDTH * 9) / 16 }}
			>
				<Ionicons name="play-circle" size={38} color="#FFFFFF" />
			</Pressable>
		);
	return <VideoPlayback url={url} pending={pending} />;
}

function VideoPlayback({ url, pending }: { url: string; pending: boolean }) {
	const { source, failed } = useVideoSource(url, pending);
	if (failed || !source)
		return (
			<View
				className="items-center justify-center rounded-md bg-black"
				style={{ width: MAX_WIDTH, height: (MAX_WIDTH * 9) / 16 }}
			>
				{failed ? (
					<Pressable
						accessibilityRole="button"
						onPress={() => {
							pushOnce(`media:${url}`, () =>
								router.push({
									pathname: "/media",
									params: { url, kind: "video" },
								}),
							);
						}}
					>
						<Text variant="label" style={{ color: "white" }}>
							Retry video
						</Text>
					</Pressable>
				) : (
					<ActivityIndicator color="white" />
				)}
			</View>
		);
	return <PlayingVideo source={source} />;
}

function PlayingVideo({ source }: { source: VideoSource }) {
	const player = useVideoPlayer(source, (video) => video.play());
	return (
		<VideoView
			player={player}
			nativeControls
			contentFit="cover"
			accessibilityLabel="Shared video"
			style={{
				width: MAX_WIDTH,
				height: (MAX_WIDTH * 9) / 16,
				borderRadius: 14,
				overflow: "hidden",
				backgroundColor: "#000",
			}}
		/>
	);
}

export default function MessageMedia({
	onImageLongPress,
	attachments,
	kind,
	alt,
	pending = false,
	clientMessageId,
	foreground,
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
	foreground?: string;
}) {
	if (!attachments.length) return null;
	return (
		<View className="gap-1">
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
					/>
				) : (
					<SharedImage
						key={
							index === 0 && clientMessageId ? clientMessageId : attachment.id
						}
						url={attachment.attachmentUrl}
						alt={alt}
						pending={pending}
						onLongPress={onImageLongPress}
					/>
				),
			)}
		</View>
	);
}
