import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { mediaSource } from "@/lib/chat-media";
import { useTheme } from "@/lib/theme";

const MAX_WIDTH = 248;

function SharedImage({ url, alt }: { url: string; alt: string }) {
	const { colors } = useTheme();
	// Unknown until the image loads; a 4:3 frame keeps the bubble stable meanwhile.
	const [ratio, setRatio] = useState(4 / 3);
	const [failed, setFailed] = useState(false);
	return (
		<Pressable
			accessibilityRole="imagebutton"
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
	);
}

function SharedVideo({ url }: { url: string }) {
	const player = useVideoPlayer(mediaSource(url));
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
	attachments,
	kind,
	alt,
}: {
	attachments: { id: string; attachmentUrl: string }[];
	kind: "IMAGE" | "VIDEO" | "TEXT" | "ATTACHMENT";
	alt: string;
}) {
	if (!attachments.length) return null;
	return (
		<View className="gap-1">
			{attachments.map((attachment) =>
				kind === "VIDEO" ? (
					<SharedVideo key={attachment.id} url={attachment.attachmentUrl} />
				) : (
					<SharedImage
						key={attachment.id}
						url={attachment.attachmentUrl}
						alt={alt}
					/>
				),
			)}
		</View>
	);
}
