import { Image } from "expo-image";
import { useEffect } from "react";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { mediaSource } from "@/lib/chat-media";

export const STICKER_SIZE = 148;

/** A sticker as it sits in the conversation: no bubble, and a springy landing when it first arrives. */
export default function StickerImage({
	url,
	size = STICKER_SIZE,
	pop = false,
	accessibilityLabel = "Sticker",
}: {
	url: string;
	size?: number;
	pop?: boolean;
	accessibilityLabel?: string;
}) {
	const reduceMotion = useReducedMotion();
	const scale = useSharedValue(pop && !reduceMotion ? 0.3 : 1);
	const tilt = useSharedValue(pop && !reduceMotion ? -14 : 0);
	useEffect(() => {
		if (!pop || reduceMotion) return;
		scale.value = withSpring(1, { damping: 9, stiffness: 220 });
		tilt.value = withSequence(
			withSpring(6, { damping: 6, stiffness: 240 }),
			withTiming(0, { duration: 220 }),
		);
	}, [pop, reduceMotion, scale, tilt]);
	const style = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
	}));
	return (
		<Animated.View style={[{ width: size, height: size }, style]}>
			<Image
				source={url.startsWith("file:") ? { uri: url } : mediaSource(url)}
				accessibilityLabel={accessibilityLabel}
				contentFit="contain"
				cachePolicy="memory-disk"
				recyclingKey={url}
				transition={120}
				style={{ width: size, height: size }}
			/>
		</Animated.View>
	);
}
