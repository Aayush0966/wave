import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useRef } from "react";
import { Pressable, View } from "react-native";
import ReanimatedSwipeable, {
	type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import type { ChatPreference } from "@/hooks/useChatPreferences";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";

function Action({
	icon,
	label,
	filled,
	side,
	onPress,
}: {
	icon: IconName;
	label: string;
	filled: boolean;
	side: "left" | "right";
	onPress: () => void;
}) {
	const { colors } = useTheme();
	const color = filled ? colors.bubbleOwnForeground : colors.accentInk;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				width: 84,
				marginLeft: side === "right" ? 8 : 0,
				marginRight: side === "left" ? 8 : 0,
				borderRadius: 24,
				alignItems: "center",
				justifyContent: "center",
				gap: 4,
				backgroundColor: filled ? colors.bubbleOwn : colors.accentSoft,
			}}
		>
			<Ionicons name={icon} size={22} color={color} />
			<Text variant="meta" style={{ color }}>
				{label}
			</Text>
		</Pressable>
	);
}

/** Swipe a conversation right to pin it, or left to mute it. */
export default function SwipeableChat({
	preference,
	onUpdate,
	children,
}: {
	preference?: ChatPreference;
	onUpdate: (change: Partial<ChatPreference>) => void;
	/** `tap` wraps the row's press handler, so a swipe doesn't also open the chat. */
	children: (tap: (open: () => void) => () => void) => ReactNode;
}) {
	const ref = useRef<SwipeableMethods>(null);
	const swiped = useRef(false);
	const tap = (open: () => void) => () => {
		if (swiped.current) ref.current?.close();
		else open();
	};
	const apply = (change: Partial<ChatPreference>) => {
		haptics.tap();
		ref.current?.close();
		onUpdate(change);
	};
	const pinned = !!preference?.pinned;
	const muted = !!preference?.muted;
	return (
		<View style={{ marginHorizontal: 16, marginBottom: 10 }}>
			<ReanimatedSwipeable
				ref={ref}
				friction={1.6}
				overshootLeft={false}
				overshootRight={false}
				onSwipeableOpenStartDrag={() => {
					swiped.current = true;
				}}
				onSwipeableClose={() => {
					swiped.current = false;
				}}
				renderLeftActions={() => (
					<Action
						side="left"
						filled
						icon={pinned ? "pin-outline" : "pin"}
						label={pinned ? "Unpin" : "Pin"}
						onPress={() => apply({ pinned: !pinned })}
					/>
				)}
				renderRightActions={() => (
					<Action
						side="right"
						filled={false}
						icon={muted ? "notifications" : "notifications-off"}
						label={muted ? "Unmute" : "Mute"}
						onPress={() => apply({ muted: !muted })}
					/>
				)}
			>
				{children(tap)}
			</ReanimatedSwipeable>
		</View>
	);
}
