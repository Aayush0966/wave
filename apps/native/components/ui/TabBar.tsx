import Ionicons from "@expo/vector-icons/Ionicons";
import { useChatStore } from "@wave/state";
import { BlurView } from "expo-blur";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	withTiming,
	ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "@/lib/haptics";
import { motion, useTheme } from "@/lib/theme";
import type { IconName } from "./IconButton";
import { Text } from "./Text";

export const TAB_ITEMS: Record<
	string,
	{ label: string; icon: IconName; activeIcon: IconName }
> = {
	index: {
		label: "Chats",
		icon: "chatbubbles-outline",
		activeIcon: "chatbubbles",
	},
	people: { label: "People", icon: "people-outline", activeIcon: "people" },
	activity: {
		label: "Activity",
		icon: "pulse-outline",
		activeIcon: "pulse",
	},
	profile: {
		label: "Profile",
		icon: "person-circle-outline",
		activeIcon: "person-circle",
	},
	settings: {
		label: "Settings",
		icon: "settings-outline",
		activeIcon: "settings",
	},
};

function UnreadBadge() {
	const unread = useChatStore(
		(state) => state.chats.filter((chat) => chat.unseenMessageCount > 0).length,
	);
	if (!unread) return null;
	return (
		<Animated.View
			key={unread}
			entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
			style={{ position: "absolute", top: -4, right: -10 }}
		>
			<View className="h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-background bg-bubble-own px-1">
				<Text variant="meta" tone="onAccent">
					{unread > 9 ? "9+" : unread}
				</Text>
			</View>
		</Animated.View>
	);
}

/** Glass tab bar. The active tab changes shape (filled icon, pill) as well as color. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
	const { colors, dark } = useTheme();
	const insets = useSafeAreaInsets();
	const count = state.routes.length;
	const [width, setWidth] = useState(0);
	const slot = width / count;
	const indicator = useAnimatedStyle(() => ({
		transform: [{ translateX: withTiming(state.index * slot, motion.quick) }],
	}));
	return (
		<View
			style={{
				position: "absolute",
				left: 16,
				right: 16,
				bottom: (insets.bottom || 8) + 4,
				borderRadius: 34,
				borderWidth: 1,
				borderColor: colors.border,
				overflow: "hidden",
			}}
		>
			<BlurView
				intensity={Platform.OS === "ios" ? 80 : 100}
				tint={dark ? "dark" : "light"}
				style={{
					position: "absolute",
					inset: 0,
					backgroundColor: `${colors.background}${Platform.OS === "ios" ? "B3" : "E6"}`,
				}}
			/>
			<View
				accessibilityRole="tablist"
				style={{ flexDirection: "row", paddingVertical: 6 }}
				onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
			>
				<Animated.View
					pointerEvents="none"
					style={[
						{
							position: "absolute",
							top: 6,
							left: 0,
							width: slot,
							alignItems: "center",
							opacity: width ? 1 : 0,
						},
						indicator,
					]}
				>
					<View
						style={{
							width: Math.max(0, slot - 8),
							height: 54,
							borderRadius: 27,
							backgroundColor: colors.accentSoft,
						}}
					/>
				</Animated.View>
				{state.routes.map((route, index) => {
					const item = TAB_ITEMS[route.name];
					if (!item) return null;
					const focused = state.index === index;
					return (
						<Pressable
							key={route.key}
							accessibilityRole="tab"
							accessibilityState={{ selected: focused }}
							accessibilityLabel={item.label}
							onPress={() => {
								const event = emitter.emit({
									type: "tabPress",
									target: route.key,
									canPreventDefault: true,
								});
								if (!focused && !event.defaultPrevented) {
									haptics.tap();
									navigateToTab(route.key);
								}
							}}
							style={{
								flex: 1,
								height: 54,
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<View>
								<Ionicons
									name={focused ? item.activeIcon : item.icon}
									size={22}
									color={focused ? colors.accentInk : colors.muted}
								/>
								{route.name === "index" && <UnreadBadge />}
							</View>
							<Text
								variant="meta"
								tone={focused ? "accent" : "muted"}
								className="mt-0.5"
							>
								{item.label}
							</Text>
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}

/** Height the tab bar covers, so scrolling lists can pad past it. */
export function useTabBarSpace() {
	const insets = useSafeAreaInsets();
	return 72 + (insets.bottom || 8);
}
