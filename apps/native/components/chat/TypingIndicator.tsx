import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	cancelAnimation,
	FadeInDown,
	FadeOut,
	useAnimatedStyle,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { useTypers } from "@/hooks/useTypers";
import { useTheme } from "@/lib/theme";

function Dot({ delay }: { delay: number }) {
	const { colors } = useTheme();
	const lift = useSharedValue(0);
	useEffect(() => {
		lift.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(-4, { duration: 260 }),
					withTiming(0, { duration: 260 }),
					withTiming(0, { duration: 280 }),
				),
				-1,
			),
		);
		return () => cancelAnimation(lift);
	}, [delay, lift]);
	const style = useAnimatedStyle(() => ({
		transform: [{ translateY: lift.value }],
		opacity: 0.45 - lift.value * 0.12,
	}));
	return (
		<Animated.View
			style={[
				{
					width: 7,
					height: 7,
					borderRadius: 4,
					backgroundColor: colors.foreground,
				},
				style,
			]}
		/>
	);
}

/** Shown only while someone is typing; the dots stop the moment the indicator expires. */
export default function TypingIndicator({
	chatId,
	senderId,
}: {
	chatId: string;
	senderId: string;
}) {
	const typers = useTypers(chatId, senderId);
	if (!typers.length) return null;
	return (
		<Animated.View
			entering={FadeInDown.springify().damping(18)}
			exiting={FadeOut.duration(150)}
			accessibilityLabel={`${typers.join(", ")} typing`}
			style={{ paddingHorizontal: 16, paddingVertical: 6 }}
		>
			<View className="h-10 flex-row items-center gap-1.5 self-start rounded-lg rounded-bl-sm bg-raised px-4">
				<Dot delay={0} />
				<Dot delay={140} />
				<Dot delay={280} />
			</View>
		</Animated.View>
	);
}
