import Ionicons from "@expo/vector-icons/Ionicons";
import { useChatStore } from "@wave/state";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, View } from "react-native";
import Animated, { Easing, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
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

export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
	const { colors, dark } = useTheme();
	const insets = useSafeAreaInsets();

	return (
		<View
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				bottom: 0,
				paddingBottom: insets.bottom || 8,
				borderTopWidth: 0.5,
				borderTopColor: colors.border,
				backgroundColor: colors.background,
			}}
		>
			<View
				accessibilityRole="tablist"
				style={{ flexDirection: "row", paddingVertical: 4 }}
			>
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
									name={focused && !dark ? item.activeIcon : item.icon}
									size={24}
									color={focused ? colors.accentInk : colors.muted}
								/>
								{route.name === "index" && <UnreadBadge />}
							</View>
							<Text
								variant="meta"
								tone={focused ? "accent" : "muted"}
								className="mt-0.5"
								style={{ fontSize: 12 }}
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
	return 63 + (insets.bottom || 8);
}
