import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import Animated, { Easing, ZoomIn, ZoomOut } from "react-native-reanimated";
import { authHeaders } from "@/lib/auth-client";
import { env } from "@/lib/env";
import { useTheme } from "@/lib/theme";
import { Text } from "./Text";

const sizes = { receipt: 18, sm: 36, md: 44, lg: 56, xl: 88 } as const;

export function initials(name: string) {
	return (
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0] ?? "")
			.join("")
			.toUpperCase() || "?"
	);
}

/** Photo or initials. The presence dot only appears when the person is really connected to this chat. */
export function Avatar({
	name,
	image,
	size = "md",
	online = false,
}: {
	name: string;
	image?: string | null;
	size?: keyof typeof sizes;
	online?: boolean;
}) {
	const { colors } = useTheme();
	const [failedImage, setFailedImage] = useState<string>();
	const box = sizes[size];
	const dot = Math.max(10, Math.round(box * 0.26));
	const resolvedSource = image
		? image.startsWith("/")
			? { uri: `${env.serverUrl}${image}`, headers: authHeaders() }
			: { uri: image }
		: null;
	return (
		<View
			style={{ width: box, height: box }}
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
		>
			{resolvedSource && image !== failedImage ? (
				<Image
					source={resolvedSource}
					recyclingKey={image ?? undefined}
					cachePolicy="memory-disk"
					onError={() => setFailedImage(image ?? undefined)}
					style={{ width: box, height: box, borderRadius: box / 2 }}
					contentFit="cover"
					transition={180}
				/>
			) : (
				<View
					className="items-center justify-center rounded-full bg-accent-soft"
					style={{ width: box, height: box }}
				>
					<Text
						variant="title"
						tone="accent"
						style={{ fontSize: box * 0.36, lineHeight: box * 0.48 }}
					>
						{initials(name)}
					</Text>
				</View>
			)}
			{online && (
				<Animated.View
					entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
					exiting={ZoomOut.duration(150)}
					style={{
						position: "absolute",
						right: 0,
						bottom: 0,
						width: dot,
						height: dot,
						borderRadius: dot / 2,
						borderWidth: 2,
						borderColor: colors.background,
						backgroundColor: colors.accent,
					}}
				/>
			)}
		</View>
	);
}
