import Ionicons from "@expo/vector-icons/Ionicons";
import { gifCredit } from "@wave/db/schemas/catalog-gif";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { mediaSource } from "@/lib/chat-media";
import { MESSAGE_LONG_PRESS_MS } from "@/lib/message-format";
import { useTheme } from "@/lib/theme";
import VoicePlayer from "./VoicePlayer";

const MAX_WIDTH = 248;

function SharedImage({
	url,
	alt,
	onLongPress,
}: {
	url: string;
	alt: string;
	onLongPress?: () => void;
}) {
	const { colors } = useTheme();
	// Unknown until the image loads; a 4:3 frame keeps the bubble stable meanwhile.
	const [ratio, setRatio] = useState(4 / 3);
	const [failed, setFailed] = useState(false);
	const credit = gifCredit(url);
	return (
		<>
			<Pressable
				accessibilityRole="imagebutton"
				accessibilityHint="Tap to view. Long press for message options."
				delayLongPress={MESSAGE_LONG_PRESS_MS}
				onLongPress={onLongPress}
				accessibilityLabel={`${alt}. Opens full screen`}
				onPress={() =>
					router.push({ pathname: "/media", params: { url, kind: "image" } })
				}
			>
				{failed ? (
					<View
						className="items-center justify-center rounded-md bg-raised"
						style={{ width: MAX_WIDTH, height: MAX_WIDTH / ratio }}
					>
						<Ionicons name="image-outline" size={28} color={colors.subtle} />
					</View>
				) : (
					<Image
						source={mediaSource(url)}
						accessibilityLabel={alt}
						contentFit="cover"
						transition={220}
						onLoad={(event) =>
							setRatio(
								Math.min(
									2,
									Math.max(0.6, event.source.width / event.source.height || 1),
								),
							)
						}
						onError={() => setFailed(true)}
						style={{
							width: MAX_WIDTH,
							height: MAX_WIDTH / ratio,
							borderRadius: 14,
							backgroundColor: colors.raised,
						}}
					/>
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

function SharedVideo({ url }: { url: string }) {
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
	return <VideoPlayback url={url} />;
}

function VideoPlayback({ url }: { url: string }) {
	const player = useVideoPlayer(mediaSource(url), (video) => video.play());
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
	foreground?: string;
}) {
	if (!attachments.length) return null;
	return (
		<View className="gap-1">
			{attachments.map((attachment) =>
				kind === "AUDIO" ? (
					<VoicePlayer
						key={attachment.id}
						source={mediaSource(attachment.attachmentUrl)}
						foreground={foreground}
						waveform={attachment.waveform}
						durationMs={attachment.durationMs}
					/>
				) : kind === "VIDEO" ? (
					<SharedVideo key={attachment.id} url={attachment.attachmentUrl} />
				) : (
					<SharedImage
						key={attachment.id}
						url={attachment.attachmentUrl}
						alt={alt}
						onLongPress={onImageLongPress}
					/>
				),
			)}
		</View>
	);
}
