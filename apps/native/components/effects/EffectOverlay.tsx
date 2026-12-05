import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageEffect } from "@wave/state";
import { useEffect, useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeOut,
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import Svg, {
	Circle,
	Defs,
	LinearGradient,
	RadialGradient,
	Rect,
	Stop,
} from "react-native-svg";
import { Text } from "@/components/ui/Text";
import { useEffectsStore } from "@/lib/effects";

const DURATION: Record<MessageEffect, number> = {
	hearts: 3600,
	kisses: 3000,
	confetti: 3800,
	fireworks: 4200,
	stars: 4400,
	sunrise: 4000,
	snow: 5000,
};

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(items: readonly T[]) =>
	items[Math.floor(Math.random() * items.length)] as T;

/** Starts at 0 and runs to 1 once, after an optional delay. */
function useProgress(delay: number, duration: number, easing = Easing.linear) {
	const progress = useSharedValue(0);
	useEffect(() => {
		progress.value = withDelay(delay, withTiming(1, { duration, easing }));
	}, [delay, duration, easing, progress]);
	return progress;
}

// --- Floating: hearts and kisses rise and sway ------------------------------

type Float = {
	x: number;
	delay: number;
	duration: number;
	sway: number;
	turns: number;
	size: number;
	rise: number;
	color: string;
	glyph?: string;
};

function FloatingParticle({
	particle,
	height,
}: {
	particle: Float;
	height: number;
}) {
	const progress = useProgress(particle.delay, particle.duration);
	const style = useAnimatedStyle(() => {
		const p = progress.value;
		return {
			opacity: p === 0 ? 0 : p < 0.12 ? p / 0.12 : p > 0.7 ? (1 - p) / 0.3 : 1,
			transform: [
				{
					translateX:
						particle.x +
						Math.sin(p * Math.PI * 2 * particle.turns) * particle.sway,
				},
				{ translateY: height + 40 - p * particle.rise },
				{ scale: p < 0.15 ? 0.4 + (p / 0.15) * 0.75 : 1.15 - p * 0.25 },
				{ rotate: `${Math.sin(p * Math.PI * 3) * 14}deg` },
			],
		};
	});
	return (
		<Animated.View style={[styles.particle, style]}>
			{particle.glyph ? (
				<Text
					style={{ fontSize: particle.size, lineHeight: particle.size * 1.25 }}
				>
					{particle.glyph}
				</Text>
			) : (
				<Ionicons name="heart" size={particle.size} color={particle.color} />
			)}
		</Animated.View>
	);
}

// --- Falling: confetti is fired from both corners, snow drifts down ---------

type Fall = {
	x: number;
	vx: number;
	vy: number;
	gravity: number;
	delay: number;
	duration: number;
	spin: number;
	width: number;
	height: number;
	color: string;
	round: boolean;
	sway: number;
	startY: number;
};

function FallingParticle({ particle }: { particle: Fall }) {
	const progress = useProgress(particle.delay, particle.duration);
	const style = useAnimatedStyle(() => {
		const t = progress.value;
		const seconds = (t * particle.duration) / 1000;
		return {
			opacity: t === 0 ? 0 : t > 0.82 ? (1 - t) / 0.18 : 1,
			transform: [
				{
					translateX:
						particle.x +
						particle.vx * seconds +
						Math.sin(seconds * 3) * particle.sway,
				},
				{
					translateY:
						particle.startY +
						particle.vy * seconds +
						0.5 * particle.gravity * seconds * seconds,
				},
				{ rotate: `${particle.spin * seconds}deg` },
				{ rotateX: `${particle.spin * 1.7 * seconds}deg` },
			],
		};
	});
	return (
		<Animated.View
			style={[
				styles.particle,
				{
					width: particle.width,
					height: particle.height,
					borderRadius: particle.round ? particle.width : 2,
					backgroundColor: particle.color,
				},
				style,
			]}
		/>
	);
}

// --- Fireworks: a trail climbs, then bursts into sparks ---------------------

type Burst = {
	x: number;
	y: number;
	delay: number;
	color: string;
	sparks: { angle: number; distance: number }[];
};

function Spark({
	burst,
	angle,
	distance,
	progress,
}: {
	burst: Burst;
	angle: number;
	distance: number;
	progress: SharedValue<number>;
}) {
	const style = useAnimatedStyle(() => {
		const p = progress.value;
		const spread = 1 - (1 - p) ** 3;
		return {
			opacity: p === 0 ? 0 : 1 - p,
			transform: [
				{ translateX: burst.x + Math.cos(angle) * distance * spread },
				{
					translateY:
						burst.y + Math.sin(angle) * distance * spread + p * p * 46,
				},
				{ scale: 1 - p * 0.6 },
			],
		};
	});
	return (
		<Animated.View
			style={[
				styles.particle,
				{
					width: 5,
					height: 5,
					borderRadius: 3,
					backgroundColor: burst.color,
					shadowColor: burst.color,
					shadowOpacity: 0.9,
					shadowRadius: 6,
				},
				style,
			]}
		/>
	);
}

function Firework({ burst, height }: { burst: Burst; height: number }) {
	const climb = useProgress(burst.delay, 520, Easing.out(Easing.quad));
	const explode = useProgress(burst.delay + 520, 1300);
	const trail = useAnimatedStyle(() => ({
		opacity: climb.value === 0 || climb.value === 1 ? 0 : 1,
		transform: [
			{ translateX: burst.x },
			{ translateY: height - (height - burst.y) * climb.value },
		],
	}));
	const flash = useAnimatedStyle(() => ({
		opacity: explode.value === 0 ? 0 : Math.max(0, 0.5 - explode.value * 2),
		transform: [
			{ translateX: burst.x - 40 },
			{ translateY: burst.y - 40 },
			{ scale: 0.5 + explode.value * 1.5 },
		],
	}));
	return (
		<>
			<Animated.View
				style={[
					styles.particle,
					{
						width: 3,
						height: 14,
						borderRadius: 2,
						backgroundColor: burst.color,
					},
					trail,
				]}
			/>
			<Animated.View
				style={[
					styles.particle,
					{
						width: 80,
						height: 80,
						borderRadius: 40,
						backgroundColor: burst.color,
					},
					flash,
				]}
			/>
			{burst.sparks.map((spark, index) => (
				<Spark
					// biome-ignore lint/suspicious/noArrayIndexKey: Sparks are generated once and never reorder.
					key={index}
					burst={burst}
					angle={spark.angle}
					distance={spark.distance}
					progress={explode}
				/>
			))}
		</>
	);
}

// --- Night sky: the screen dims, stars twinkle, a shooting star passes -------

type Star = {
	x: number;
	y: number;
	size: number;
	delay: number;
	speed: number;
};

function Twinkle({ star }: { star: Star }) {
	const glow = useSharedValue(0);
	useEffect(() => {
		glow.value = withDelay(
			star.delay,
			withRepeat(
				withSequence(
					withTiming(1, { duration: star.speed }),
					withTiming(0.25, { duration: star.speed }),
				),
				-1,
			),
		);
	}, [glow, star]);
	const style = useAnimatedStyle(() => ({
		opacity: glow.value,
		transform: [
			{ translateX: star.x },
			{ translateY: star.y },
			{ scale: 0.7 + glow.value * 0.5 },
		],
	}));
	return (
		<Animated.View
			style={[
				styles.particle,
				{
					width: star.size,
					height: star.size,
					borderRadius: star.size,
					backgroundColor: "#FFFBEB",
					shadowColor: "#FDE68A",
					shadowOpacity: 1,
					shadowRadius: 4,
				},
				style,
			]}
		/>
	);
}

function ShootingStar({ width, height }: { width: number; height: number }) {
	const progress = useProgress(1100, 900, Easing.in(Easing.quad));
	const style = useAnimatedStyle(() => ({
		opacity: progress.value === 0 ? 0 : 1 - progress.value,
		transform: [
			{ translateX: width * 0.85 - progress.value * width * 0.7 },
			{ translateY: height * 0.12 + progress.value * height * 0.22 },
			{ rotate: "-28deg" },
		],
	}));
	return (
		<Animated.View
			style={[
				styles.particle,
				{ width: 90, height: 2, borderRadius: 1, backgroundColor: "#FFFFFF" },
				style,
			]}
		/>
	);
}

function NightSky({ width, height, duration }: Scene) {
	const stars = useMemo<Star[]>(
		() =>
			Array.from({ length: 46 }, () => ({
				x: random(0, width),
				y: random(0, height * 0.75),
				size: random(1.5, 3.6),
				delay: random(0, 900),
				speed: random(500, 1100),
			})),
		[width, height],
	);
	const moon = useProgress(0, 1600, Easing.out(Easing.cubic));
	const moonStyle = useAnimatedStyle(() => ({
		opacity: moon.value,
		transform: [{ translateY: 40 - moon.value * 40 }],
	}));
	return (
		<Veil color="rgba(8, 12, 38, 0.62)" duration={duration}>
			{stars.map((star, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: Stars are generated once and never reorder.
				<Twinkle key={index} star={star} />
			))}
			<ShootingStar width={width} height={height} />
			<Animated.View
				style={[
					{ position: "absolute", top: height * 0.16, right: width * 0.14 },
					moonStyle,
				]}
			>
				<Text style={{ fontSize: 64, lineHeight: 80 }}>🌙</Text>
			</Animated.View>
		</Veil>
	);
}

// --- Sunrise: warm light climbs from the bottom ------------------------------

function Sunrise({ width, height, duration }: Scene) {
	const rise = useProgress(0, 1900, Easing.out(Easing.cubic));
	const sun = useAnimatedStyle(() => ({
		transform: [
			{ translateY: height * 0.35 * (1 - rise.value) },
			{ scale: 0.8 + rise.value * 0.2 },
		],
	}));
	const rays = useSharedValue(0);
	useEffect(() => {
		rays.value = withRepeat(
			withTiming(1, { duration: 9000, easing: Easing.linear }),
			-1,
		);
	}, [rays]);
	const rayStyle = useAnimatedStyle(() => ({
		transform: [{ rotate: `${rays.value * 360}deg` }],
	}));
	const size = width * 1.6;
	return (
		<Veil color="transparent" duration={duration}>
			<Svg width={width} height={height} style={StyleSheet.absoluteFill}>
				<Defs>
					<LinearGradient id="sky" x1="0" y1="1" x2="0" y2="0">
						<Stop offset="0" stopColor="#FB923C" stopOpacity="0.55" />
						<Stop offset="0.45" stopColor="#FDE68A" stopOpacity="0.25" />
						<Stop offset="1" stopColor="#FDE68A" stopOpacity="0" />
					</LinearGradient>
				</Defs>
				<Rect width={width} height={height} fill="url(#sky)" />
			</Svg>
			<Animated.View
				style={[
					{
						position: "absolute",
						left: (width - size) / 2,
						top: height * 0.62 - size / 2,
						width: size,
						height: size,
						alignItems: "center",
						justifyContent: "center",
					},
					sun,
				]}
			>
				<Animated.View style={[StyleSheet.absoluteFill, rayStyle]}>
					{Array.from({ length: 12 }, (_, index) => (
						<View
							// biome-ignore lint/suspicious/noArrayIndexKey: Rays are fixed decoration.
							key={index}
							style={{
								position: "absolute",
								left: size / 2 - 3,
								top: 0,
								width: 6,
								height: size / 2,
								borderRadius: 3,
								backgroundColor: "rgba(253, 230, 138, 0.18)",
								transform: [
									{ translateY: size / 4 },
									{ rotate: `${index * 30}deg` },
									{ translateY: -size / 4 },
								],
							}}
						/>
					))}
				</Animated.View>
				<Svg width={260} height={260}>
					<Defs>
						<RadialGradient id="sun" cx="50%" cy="50%" r="50%">
							<Stop offset="0" stopColor="#FEF3C7" stopOpacity="1" />
							<Stop offset="0.35" stopColor="#FCD34D" stopOpacity="0.95" />
							<Stop offset="0.6" stopColor="#FB923C" stopOpacity="0.35" />
							<Stop offset="1" stopColor="#FB923C" stopOpacity="0" />
						</RadialGradient>
					</Defs>
					<Circle cx={130} cy={130} r={130} fill="url(#sun)" />
				</Svg>
			</Animated.View>
		</Veil>
	);
}

// --- Shared scene pieces -----------------------------------------------------

type Scene = { width: number; height: number; duration: number };

/** A tint that fades in, holds, and fades out over the effect's lifetime. */
function Veil({
	color,
	duration,
	children,
}: {
	color: string;
	duration: number;
	children?: React.ReactNode;
}) {
	const opacity = useSharedValue(0);
	useEffect(() => {
		opacity.value = withSequence(
			withTiming(1, { duration: 450 }),
			withDelay(duration - 1100, withTiming(0, { duration: 650 })),
		);
	}, [duration, opacity]);
	const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
	return (
		<Animated.View
			style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]}
		>
			{children}
		</Animated.View>
	);
}

const HEART_COLORS = ["#F43F5E", "#FB7185", "#EC4899", "#F472B6", "#E11D48"];
const CONFETTI_COLORS = [
	"#F43F5E",
	"#F59E0B",
	"#10B981",
	"#3B82F6",
	"#A855F7",
	"#FACC15",
	"#22D3EE",
];
const FIREWORK_COLORS = ["#FDE047", "#F472B6", "#60A5FA", "#34D399", "#FB923C"];

function Particles({
	effect,
	width,
	height,
	duration,
}: Scene & { effect: MessageEffect }) {
	const floats = useMemo<Float[]>(() => {
		if (effect !== "hearts" && effect !== "kisses") return [];
		const count = effect === "hearts" ? 26 : 16;
		return Array.from({ length: count }, () => ({
			x: random(-10, width - 30),
			delay: random(0, 1300),
			duration: random(2000, 2600),
			sway: random(10, 34),
			turns: random(0.6, 1.4),
			size: random(18, 40),
			rise: random(height * 0.55, height * 0.95),
			color: pick(HEART_COLORS),
			glyph: effect === "kisses" ? pick(["😘", "💋", "😘", "💕"]) : undefined,
		}));
	}, [effect, width, height]);
	const falls = useMemo<Fall[]>(() => {
		if (effect === "confetti")
			return Array.from({ length: 84 }, (_, index) => {
				const fromLeft = index % 2 === 0;
				return {
					x: fromLeft ? -10 : width + 10,
					startY: height * 0.82,
					vx: (fromLeft ? 1 : -1) * random(width * 0.12, width * 0.55),
					vy: -random(height * 0.55, height * 0.95),
					gravity: height * 0.62,
					delay: random(0, 260),
					duration: random(2800, 3500),
					spin: random(-540, 540),
					width: random(6, 10),
					height: random(10, 16),
					color: pick(CONFETTI_COLORS),
					round: Math.random() < 0.2,
					sway: random(6, 18),
				};
			});
		if (effect === "snow")
			return Array.from({ length: 64 }, () => {
				const size = random(3, 8);
				return {
					x: random(0, width),
					startY: -20,
					vx: random(-8, 8),
					vy: random(height * 0.2, height * 0.32),
					gravity: 0,
					delay: random(0, 1800),
					duration: random(3200, 4200),
					spin: 0,
					width: size,
					height: size,
					color: "rgba(255,255,255,0.92)",
					round: true,
					sway: random(8, 24),
				};
			});
		return [];
	}, [effect, width, height]);
	const bursts = useMemo<Burst[]>(() => {
		if (effect !== "fireworks") return [];
		return Array.from({ length: 5 }, (_, index) => ({
			x: random(width * 0.15, width * 0.85),
			y: random(height * 0.15, height * 0.45),
			delay: index * 520 + random(0, 160),
			color: pick(FIREWORK_COLORS),
			sparks: Array.from({ length: 22 }, (_, spark) => ({
				angle: (spark / 22) * Math.PI * 2 + random(-0.08, 0.08),
				distance: random(70, 120),
			})),
		}));
	}, [effect, width, height]);

	if (effect === "stars")
		return <NightSky width={width} height={height} duration={duration} />;
	if (effect === "sunrise")
		return <Sunrise width={width} height={height} duration={duration} />;
	return (
		<>
			{effect === "fireworks" && (
				<Veil color="rgba(6, 8, 20, 0.45)" duration={duration} />
			)}
			{effect === "snow" && (
				<Veil color="rgba(186, 230, 253, 0.16)" duration={duration} />
			)}
			{floats.map((particle, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: Particles are generated once and never reorder.
				<FloatingParticle key={index} particle={particle} height={height} />
			))}
			{falls.map((particle, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: Particles are generated once and never reorder.
				<FallingParticle key={index} particle={particle} />
			))}
			{bursts.map((burst, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: Bursts are generated once and never reorder.
				<Firework key={index} burst={burst} height={height} />
			))}
		</>
	);
}

const CALM_GLYPH: Record<MessageEffect, string> = {
	hearts: "❤️",
	kisses: "😘",
	confetti: "🎉",
	fireworks: "🎆",
	stars: "🌙",
	sunrise: "☀️",
	snow: "❄️",
};

/** With reduced motion on, the moment is marked by one still symbol that fades in and out. */
function CalmMoment({
	effect,
	duration,
}: {
	effect: MessageEffect;
	duration: number;
}) {
	return (
		<Veil color="rgba(0,0,0,0.18)" duration={Math.min(duration, 2200)}>
			<View style={[StyleSheet.absoluteFill, styles.center]}>
				<Text style={{ fontSize: 88, lineHeight: 110 }}>
					{CALM_GLYPH[effect]}
				</Text>
			</View>
		</Veil>
	);
}

/** Full-screen celebration for messages like "happy birthday". Never takes touches. */
export default function EffectOverlay() {
	const current = useEffectsStore((state) => state.current);
	const finish = useEffectsStore((state) => state.finish);
	const { width, height } = useWindowDimensions();
	const reduceMotion = useReducedMotion();
	const timer = useSharedValue(0);
	useEffect(() => {
		if (!current) return;
		const duration = DURATION[current.effect];
		timer.value = 0;
		timer.value = withTiming(
			1,
			{ duration: reduceMotion ? Math.min(duration, 2200) : duration },
			(done) => {
				if (done) runOnJS(finish)(current.id);
			},
		);
	}, [current, finish, reduceMotion, timer]);
	if (!current) return null;
	const duration = DURATION[current.effect];
	return (
		<Animated.View
			key={current.id}
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			entering={FadeIn.duration(120)}
			exiting={FadeOut.duration(200)}
			style={[StyleSheet.absoluteFill, { zIndex: 50, elevation: 50 }]}
		>
			{reduceMotion ? (
				<CalmMoment effect={current.effect} duration={duration} />
			) : (
				<Particles
					effect={current.effect}
					width={width}
					height={height}
					duration={duration}
				/>
			)}
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	particle: { position: "absolute", left: 0, top: 0 },
	center: { alignItems: "center", justifyContent: "center" },
});
