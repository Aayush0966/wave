import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	cancelAnimation,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";

/** Placeholder rows shaped like the chat rows that replace them; the shimmer stops when data arrives. */
export function ChatRowSkeleton({ rows = 6 }: { rows?: number }) {
	const pulse = useSharedValue(0.5);
	useEffect(() => {
		pulse.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
		return () => cancelAnimation(pulse);
	}, [pulse]);
	const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
	return (
		<Animated.View
			style={style}
			accessibilityLabel="Loading conversations"
			accessibilityRole="progressbar"
		>
			{Array.from({ length: rows }, (_, index) => (
				<View key={index} className="flex-row items-center gap-3.5 px-5 py-3">
					<View className="h-14 w-14 rounded-full bg-raised" />
					<View className="flex-1 gap-2">
						<View className="h-3.5 w-2/5 rounded-sm bg-raised" />
						<View className="h-3 w-4/5 rounded-sm bg-raised" />
					</View>
				</View>
			))}
		</Animated.View>
	);
}
