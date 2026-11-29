import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, useWindowDimensions, View } from "react-native";
import {
	Gesture,
	GestureDetector,
	GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { springs, useTheme } from "@/lib/theme";
import type { IconName } from "./IconButton";
import { Text } from "./Text";

/**
 * Bottom sheet that springs up from the edge it is dragged back to.
 * `onClosed` fires after the exit finishes, so a follow-up dialog never fights the dismissal.
 */
export function Sheet({
	visible,
	onClose,
	onClosed,
	title,
	children,
}: {
	visible: boolean;
	onClose: () => void;
	onClosed?: () => void;
	title?: string;
	children: React.ReactNode;
}) {
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const [mounted, setMounted] = useState(visible);
	const offset = useSharedValue(height);
	const latest = useRef({ onClosed });
	latest.current = { onClosed };

	useEffect(() => {
		if (visible) {
			setMounted(true);
			offset.value = height;
			offset.value = withSpring(0, springs.soft);
		} else if (mounted) {
			const finish = () => {
				setMounted(false);
				latest.current.onClosed?.();
			};
			offset.value = withTiming(height, { duration: 220 }, (done) => {
				if (done) runOnJS(finish)();
			});
		}
	}, [visible, height, mounted, offset]);

	const drag = Gesture.Pan()
		.onChange((event) => {
			offset.value = Math.max(0, offset.value + event.changeY);
		})
		.onEnd((event) => {
			if (offset.value > 120 || event.velocityY > 900) runOnJS(onClose)();
			else offset.value = withSpring(0, springs.snappy);
		});

	const panel = useAnimatedStyle(() => ({
		transform: [{ translateY: offset.value }],
	}));
	const backdrop = useAnimatedStyle(() => ({
		opacity: Math.max(0, 1 - offset.value / 500) * 0.5,
	}));

	if (!mounted) return null;
	return (
		<Modal
			transparent
			visible
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onClose}
			animationType="none"
		>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Animated.View
					style={[
						{ position: "absolute", inset: 0, backgroundColor: "#000" },
						backdrop,
					]}
				>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Close"
						style={{ flex: 1 }}
						onPress={onClose}
					/>
				</Animated.View>
				<Animated.View
					style={[
						{ position: "absolute", left: 0, right: 0, bottom: 0 },
						panel,
					]}
				>
					<View
						className="rounded-t-[28px] bg-surface px-4 pt-2"
						style={{ paddingBottom: insets.bottom + 12 }}
					>
						<GestureDetector gesture={drag}>
							<View className="items-center pt-1 pb-3">
								<View className="h-1 w-10 rounded-full bg-border" />
							</View>
						</GestureDetector>
						{title ? (
							<Text
								variant="label"
								tone="muted"
								numberOfLines={1}
								className="mb-2 px-2"
							>
								{title}
							</Text>
						) : null}
						{children}
					</View>
				</Animated.View>
			</GestureHandlerRootView>
		</Modal>
	);
}

export type SheetAction = {
	label: string;
	icon: IconName;
	onPress: () => void;
	destructive?: boolean;
	disabled?: boolean;
};

/** A sheet of actions. The chosen action runs once the sheet has finished closing. */
export function ActionSheet({
	visible,
	onClose,
	title,
	actions,
}: {
	visible: boolean;
	onClose: () => void;
	title?: string;
	actions: SheetAction[];
}) {
	const { colors } = useTheme();
	const chosen = useRef<(() => void) | null>(null);
	return (
		<Sheet
			visible={visible}
			onClose={onClose}
			title={title}
			onClosed={() => {
				const action = chosen.current;
				chosen.current = null;
				action?.();
			}}
		>
			<View className="overflow-hidden rounded-md bg-raised">
				{actions.map((action, index) => (
					<Pressable
						key={action.label}
						accessibilityRole="button"
						accessibilityState={{ disabled: action.disabled }}
						disabled={action.disabled}
						onPress={() => {
							chosen.current = action.onPress;
							onClose();
						}}
						className={`flex-row items-center gap-3 px-4 py-4 active:bg-border ${index ? "border-border border-t" : ""}`}
						style={{ opacity: action.disabled ? 0.4 : 1 }}
					>
						<Ionicons
							name={action.icon}
							size={20}
							color={action.destructive ? colors.danger : colors.foreground}
						/>
						<Text
							variant="body"
							tone={action.destructive ? "danger" : "default"}
						>
							{action.label}
						</Text>
					</Pressable>
				))}
			</View>
		</Sheet>
	);
}
