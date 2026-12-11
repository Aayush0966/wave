import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import {
	BackHandler,
	Modal,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import {
	Gesture,
	GestureDetector,
	GestureHandlerRootView,
} from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { motion, useTheme } from "@/lib/theme";
import type { IconName } from "./IconButton";
import { Text } from "./Text";

/**
 * Bottom sheet that slides up from the bottom edge.
 * `onClosed` fires after the exit finishes, so a follow-up dialog never fights the dismissal.
 */
export function Sheet({
	inline = false,
	avoidKeyboard = false,
	visible,
	onClose,
	onClosed,
	onRequestClose = onClose,
	title,
	children,
}: {
	inline?: boolean;
	avoidKeyboard?: boolean;
	visible: boolean;
	onClose: () => void;
	onClosed?: () => void;
	onRequestClose?: () => void;
	title?: string;
	children: React.ReactNode;
}) {
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const { height: keyboardHeight } = useReanimatedKeyboardAnimation();
	const [mounted, setMounted] = useState(visible);
	const offset = useSharedValue(height);
	const open = useRef(visible);
	const latest = useRef({ height, visible, onClosed });
	latest.current = { height, visible, onClosed };

	useEffect(() => {
		const { height: distance } = latest.current;
		if (visible) {
			open.current = true;
			setMounted(true);
			offset.value = distance;
			offset.value = withTiming(0, motion.standard);
		} else if (open.current) {
			const finish = () => {
				if (latest.current.visible) return;
				open.current = false;
				setMounted(false);
				latest.current.onClosed?.();
			};
			offset.value = withTiming(distance, { duration: 220 }, (done) => {
				if (done) runOnJS(finish)();
			});
		}
	}, [visible, offset]);

	useEffect(() => {
		if (!inline || !mounted) return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				if (visible) onRequestClose();
				return true;
			},
		);
		return () => subscription.remove();
	}, [inline, mounted, onRequestClose, visible]);

	const drag = Gesture.Pan()
		.onChange((event) => {
			offset.value = Math.max(0, offset.value + event.changeY);
		})
		.onEnd((event) => {
			if (offset.value > 120 || event.velocityY > 900) runOnJS(onClose)();
			else offset.value = withTiming(0, motion.quick);
		});

	const panel = useAnimatedStyle(() => ({
		// The sheet's modal has its own window on Android, so resizing the chat
		// window alone leaves keyboard fields and GIF results behind the IME.
		transform: [
			{ translateY: offset.value + (avoidKeyboard ? keyboardHeight.value : 0) },
		],
	}));
	const backdrop = useAnimatedStyle(() => ({
		opacity: Math.max(0, 1 - offset.value / 500) * 0.5,
	}));

	if (!mounted) return null;
	const content = (
		<View
			style={{ flex: 1 }}
			pointerEvents={visible ? "auto" : "none"}
			accessibilityViewIsModal
		>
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
				style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, panel]}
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
		</View>
	);
	if (inline)
		return (
			<View style={[StyleSheet.absoluteFill, { zIndex: 20 }]}>{content}</View>
		);
	return (
		<Modal
			transparent
			visible
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onRequestClose}
			animationType="none"
		>
			<GestureHandlerRootView style={{ flex: 1 }}>
				{content}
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
