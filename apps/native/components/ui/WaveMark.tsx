import { icons } from "@wave/ui";
import { Image, type ImageSource } from "expo-image";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	Easing,
	useAnimatedProps,
	useSharedValue,
	withDelay,
	withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "@/lib/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const WAVE =
	"M2 22 C 14 22, 16 6, 30 6 S 46 38, 60 38 S 76 6, 90 6 S 106 22, 118 22";
const LENGTH = 190;

/** The Wave wordmark with a signal line that draws once, the way a message goes out. */
export function WaveMark({ animated = true }: { animated?: boolean }) {
	const { colors } = useTheme();
	const progress = useSharedValue(animated ? 0 : 1);
	useEffect(() => {
		if (!animated) return;
		progress.value = withDelay(
			150,
			withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }),
		);
	}, [animated, progress]);
	const line = useAnimatedProps(() => ({
		strokeDashoffset: LENGTH * (1 - progress.value),
	}));
	return (
		<View
			accessibilityRole="image"
			accessibilityLabel="Wave"
			className="items-start gap-3"
		>
			<Image
				source={icons.lightLogo as unknown as ImageSource}
				tintColor={colors.foreground}
				contentFit="contain"
				style={{ width: 112, height: 44 }}
			/>
			<Svg width={120} height={44} viewBox="0 0 120 44">
				<AnimatedPath
					d={WAVE}
					stroke={colors.accent}
					strokeWidth={3.5}
					strokeLinecap="round"
					fill="none"
					strokeDasharray={LENGTH}
					animatedProps={line}
				/>
			</Svg>
		</View>
	);
}
