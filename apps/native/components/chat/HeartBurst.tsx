import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect } from "react";
import Animated, {
	Easing,
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";

const SPARKS = 7;
const BIG = 76;

function Spark({
	index,
	progress,
}: {
	index: number;
	progress: SharedValue<number>;
}) {
	const angle = (index / SPARKS) * Math.PI * 2 - Math.PI / 2;
	const style = useAnimatedStyle(() => {
		const p = progress.value;
		const reach = 30 + 34 * (1 - (1 - p) ** 2);
		return {
			opacity: p < 0.1 ? p * 10 : 1 - p,
			transform: [
				{ translateX: Math.cos(angle) * reach - 7 },
				{ translateY: Math.sin(angle) * reach - 7 },
				{ scale: 0.4 + (1 - p) * 0.7 },
			],
		};
	});
	return (
		<Animated.View style={[{ position: "absolute" }, style]}>
			<Ionicons
				name="heart"
				size={14}
				color={index % 2 ? "#FB7185" : "#F43F5E"}
			/>
		</Animated.View>
	);
}

/** The heart that pops where you double-tapped, with a ring of small hearts flying out. */
export default function HeartBurst({
	x,
	y,
	onDone,
}: {
	x: number;
	y: number;
	onDone: () => void;
}) {
	const reduceMotion = useReducedMotion();
	const scale = useSharedValue(0);
	const opacity = useSharedValue(1);
	const sparks = useSharedValue(0);
	useEffect(() => {
		scale.value = reduceMotion
			? 1
			: withSequence(
					withSpring(1.15, { damping: 7, stiffness: 260 }),
					withTiming(1, { duration: 120 }),
				);
		sparks.value = reduceMotion
			? 0
			: withTiming(1, { duration: 620, easing: Easing.out(Easing.quad) });
		opacity.value = withDelay(
			reduceMotion ? 500 : 420,
			withTiming(0, { duration: 260 }, (done) => {
				if (done) runOnJS(onDone)();
			}),
		);
	}, [onDone, opacity, reduceMotion, scale, sparks]);
	const heart = useAnimatedStyle(() => ({
		opacity: opacity.value,
		transform: [
			{ scale: scale.value },
			{ rotate: `${(1 - scale.value) * -18}deg` },
		],
	}));
	return (
		<Animated.View
			pointerEvents="none"
			style={{
				position: "absolute",
				left: x,
				top: y,
				width: 0,
				height: 0,
				alignItems: "center",
				justifyContent: "center",
				zIndex: 10,
			}}
		>
			{Array.from({ length: SPARKS }, (_, index) => (
				<Spark
					// biome-ignore lint/suspicious/noArrayIndexKey: The ring is fixed decoration.
					key={index}
					index={index}
					progress={sparks}
				/>
			))}
			<Animated.View
				style={[
					{
						position: "absolute",
						left: -BIG / 2,
						top: -BIG / 2,
						shadowColor: "#E11D48",
						shadowOpacity: 0.45,
						shadowRadius: 16,
						shadowOffset: { width: 0, height: 6 },
					},
					heart,
				]}
			>
				<Ionicons name="heart" size={BIG} color="#F43F5E" />
			</Animated.View>
		</Animated.View>
	);
}
