import { Pressable, type PressableProps, type ViewStyle } from "react-native";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { springs } from "@/lib/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A pressable that dips slightly under the finger, confirming the touch landed before the action runs. */
export function PressableScale({
	scaleTo = 0.96,
	style,
	onPressIn,
	onPressOut,
	...props
}: PressableProps & { scaleTo?: number; style?: ViewStyle | ViewStyle[] }) {
	const scale = useSharedValue(1);
	const animated = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));
	return (
		<AnimatedPressable
			{...props}
			style={[animated, style]}
			onPressIn={(event) => {
				scale.value = withSpring(scaleTo, springs.snappy);
				onPressIn?.(event);
			}}
			onPressOut={(event) => {
				scale.value = withSpring(1, springs.snappy);
				onPressOut?.(event);
			}}
		/>
	);
}
