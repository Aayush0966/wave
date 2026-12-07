import type { ReactNode } from "react";
import { RefreshControl, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, {
	Extrapolation,
	interpolate,
	type SharedValue,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderArt } from "@/components/ui/HeaderArt";
import { HorizonLandscape } from "@/components/ui/HorizonLandscape";
import { useTabBarSpace } from "@/components/ui/TabBar";
import { Text } from "@/components/ui/Text";
import { ThreadsBackground } from "@/components/ui/ThreadsBackground";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/lib/theme";

/** Scroll position for a page, so its large title can hand off to the compact bar. */
export function usePageScroll() {
	const scrollY = useSharedValue(0);
	const onScroll = useAnimatedScrollHandler((event) => {
		scrollY.value = event.contentOffset.y;
	});
	return { scrollY, onScroll };
}

export function PageHeader({
	title,
	description,
	action,
	scrollY,
	animated = false,
	transparent = false,
}: {
	title: string;
	description: ReactNode;
	action?: ReactNode;
	scrollY: SharedValue<number>;
	animated?: boolean;
	transparent?: boolean;
}) {
	const insets = useSafeAreaInsets();
	const { colors, dark, landscape } = useTheme();
	// The large title drifts up and fades as the compact title takes over.
	const fade = useAnimatedStyle(() => ({
		opacity: interpolate(scrollY.value, [0, 48], [1, 0], Extrapolation.CLAMP),
		transform: [
			{
				translateY: interpolate(
					scrollY.value,
					[-80, 0, 60],
					[12, 0, -10],
					Extrapolation.CLAMP,
				),
			},
		],
	}));
	return (
		<View
			className="flex-row items-start justify-between gap-4 overflow-hidden px-5"
			style={{
				paddingTop: insets.top + (landscape && dark ? 20 : 30),
				paddingBottom: landscape ? 40 : 28,
				marginBottom: landscape && animated ? 0 : 16,
				minHeight: landscape ? 164 : undefined,
				borderBottomLeftRadius: landscape ? 0 : 32,
				borderBottomRightRadius: landscape ? 0 : 32,
			}}
		>
			{!transparent &&
				(landscape ? <HorizonLandscape position="header" /> : <HeaderArt />)}
			{animated && !landscape && (
				<ThreadsBackground
					color={colors.accent}
					accent={colors.warning}
					from={colors.accentSoft}
					to={colors.background}
					opacity={dark ? 0.55 : 0.4}
					angle={-6}
				/>
			)}
			<Animated.View style={[{ flex: 1 }, fade]}>
				<Text
					variant="display"
					accessibilityRole="header"
					style={
						landscape && animated
							? { fontSize: dark ? 46 : 52, lineHeight: dark ? 52 : 59 }
							: undefined
					}
				>
					{title}
				</Text>
				{typeof description === "string" ? (
					<Text variant="caption" tone="muted" className="mt-1">
						{description}
					</Text>
				) : (
					description
				)}
			</Animated.View>
			{action}
		</View>
	);
}

export function CompactBar({
	title,
	scrollY,
}: {
	title: string;
	scrollY: SharedValue<number>;
}) {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const bar = useAnimatedStyle(() => ({
		opacity: interpolate(scrollY.value, [36, 64], [0, 1], Extrapolation.CLAMP),
	}));
	return (
		<Animated.View
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={[
				{
					position: "absolute",
					top: 0,
					left: 0,
					right: 0,
					paddingTop: insets.top,
					height: insets.top + 48,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: colors.background,
					borderBottomWidth: 0.5,
					borderBottomColor: colors.border,
				},
				bar,
			]}
		>
			<Text variant="heading">{title}</Text>
		</Animated.View>
	);
}

export default function PageContent({
	title,
	description,
	action,
	children,
	keyboardAware = false,
	onRefresh,
}: {
	title: string;
	description: string;
	action?: ReactNode;
	children: ReactNode;
	keyboardAware?: boolean;
	onRefresh?: () => Promise<unknown>;
}) {
	const { scrollY, onScroll } = usePageScroll();
	const { colors } = useTheme();
	const tabBarSpace = useTabBarSpace();
	const refresh = usePullToRefresh(onRefresh);
	const ScrollView = keyboardAware
		? KeyboardAwareScrollView
		: Animated.ScrollView;
	return (
		<View className="flex-1 bg-background">
			<ScrollView
				{...(keyboardAware && { bottomOffset: tabBarSpace + 16 })}
				onScroll={onScroll}
				scrollEventThrottle={16}
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{ paddingBottom: tabBarSpace + 24 }}
				refreshControl={
					onRefresh ? (
						<RefreshControl
							{...refresh}
							tintColor={colors.accent}
							colors={[colors.accent]}
						/>
					) : undefined
				}
			>
				<PageHeader
					title={title}
					description={description}
					action={action}
					scrollY={scrollY}
				/>
				<View className="px-5">{children}</View>
			</ScrollView>
			<CompactBar title={title} scrollY={scrollY} />
		</View>
	);
}
