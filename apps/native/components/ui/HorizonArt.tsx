import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	ReduceMotion,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import Svg, {
	Circle,
	ClipPath,
	Defs,
	G,
	LinearGradient,
	Path,
	Rect,
	Stop,
} from "react-native-svg";
import { useTheme } from "@/lib/theme";

const WIDTH = 132;
const HEIGHT = 168;
const ARCH = `M0 ${HEIGHT} V66 A66 66 0 0 1 ${WIDTH} 66 V${HEIGHT} Z`;

function wave(y: number) {
	let d = `M-${WIDTH} ${y}`;
	for (let x = -WIDTH; x < WIDTH * 2; x += WIDTH / 2)
		d += ` q ${WIDTH / 8} -10 ${WIDTH / 4} 0 t ${WIDTH / 4} 0`;
	return `${d} V${HEIGHT} H-${WIDTH} Z`;
}

/** An arched window onto the sea: the sun by day, the moon by night. */
export function HorizonArt() {
	const { dark } = useTheme();
	const drift = useSharedValue(0);
	const bob = useSharedValue(0);
	useEffect(() => {
		const options = { reduceMotion: ReduceMotion.System };
		drift.value = withRepeat(
			withTiming(1, { duration: 9000, easing: Easing.linear, ...options }),
			-1,
		);
		bob.value = withRepeat(
			withTiming(1, {
				duration: 3800,
				easing: Easing.inOut(Easing.sin),
				...options,
			}),
			-1,
			true,
		);
		return () => {
			cancelAnimation(drift);
			cancelAnimation(bob);
		};
	}, [drift, bob]);
	const water = useAnimatedStyle(() => ({
		transform: [{ translateX: (drift.value * WIDTH) / 2 }],
	}));
	const orb = useAnimatedStyle(() => ({
		transform: [{ translateY: bob.value * 7 }],
	}));
	const sky = dark ? ["#0B2B22", "#06130F"] : ["#FFF6E2", "#F1DFB6"];
	const fill = { position: "absolute" as const, left: 0, top: 0 };
	return (
		<View
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{
				width: WIDTH,
				height: HEIGHT,
				overflow: "hidden",
				borderTopLeftRadius: WIDTH / 2,
				borderTopRightRadius: WIDTH / 2,
				borderBottomLeftRadius: 18,
				borderBottomRightRadius: 18,
			}}
		>
			<Svg style={fill} width={WIDTH} height={HEIGHT}>
				<Defs>
					<LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
						<Stop offset="0" stopColor={sky[0]} />
						<Stop offset="1" stopColor={sky[1]} />
					</LinearGradient>
					<ClipPath id="arch">
						<Path d={ARCH} />
					</ClipPath>
				</Defs>
				<G clipPath="url(#arch)">
					<Rect width={WIDTH} height={HEIGHT} fill="url(#sky)" />
					{dark &&
						[
							[28, 48],
							[98, 36],
							[108, 82],
							[20, 92],
							[66, 20],
						].map(([x, y]) => (
							<Circle key={`${x}-${y}`} cx={x} cy={y} r={1.6} fill="#E8C988" />
						))}
				</G>
			</Svg>
			<Animated.View style={[fill, orb]}>
				<Svg width={WIDTH} height={HEIGHT}>
					<Circle
						cx={WIDTH / 2}
						cy={76}
						r={34}
						fill={dark ? "#F1EADB" : "#D9A441"}
						opacity={0.16}
					/>
					<Circle
						cx={WIDTH / 2}
						cy={76}
						r={23}
						fill={dark ? "#F1EADB" : "#C2913F"}
					/>
				</Svg>
			</Animated.View>
			<Animated.View style={[fill, water]}>
				<Svg width={WIDTH} height={HEIGHT} style={{ overflow: "visible" }}>
					<Path d={wave(112)} fill={dark ? "#163127" : "#1C6A55"} />
					<Path d={wave(130)} fill={dark ? "#0E241C" : "#0E4234"} />
					<Path d={wave(148)} fill={dark ? "#091B15" : "#06261E"} />
				</Svg>
			</Animated.View>
		</View>
	);
}
