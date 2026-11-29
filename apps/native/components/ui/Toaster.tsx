import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	FadeOutUp,
	LinearTransition,
	runOnJS,
	SlideInUp,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { springs, useTheme } from "@/lib/theme";
import { type Toast, useToastStore } from "@/lib/toast";
import { Text } from "./Text";

const icons = {
	neutral: "chatbubble-ellipses",
	error: "alert-circle",
	success: "checkmark-circle",
} as const;

function ToastCard({ toast }: { toast: Toast }) {
	const { colors } = useTheme();
	const dismiss = useToastStore((state) => state.dismiss);
	const offset = useSharedValue(0);
	useEffect(() => {
		const timer = setTimeout(
			() => dismiss(toast.id),
			toast.action ? 5000 : 3500,
		);
		return () => clearTimeout(timer);
	}, [dismiss, toast.id, toast.action]);
	const swipe = Gesture.Pan()
		.onChange((event) => {
			offset.value = Math.min(0, offset.value + event.changeY);
		})
		.onEnd((event) => {
			if (offset.value < -24 || event.velocityY < -500)
				runOnJS(dismiss)(toast.id);
			else offset.value = withSpring(0, springs.snappy);
		});
	const style = useAnimatedStyle(() => ({
		transform: [{ translateY: offset.value }],
	}));
	const tint =
		toast.tone === "error"
			? colors.danger
			: toast.tone === "success"
				? colors.accent
				: colors.accentInk;
	return (
		<GestureDetector gesture={swipe}>
			<Animated.View
				entering={SlideInUp.springify().damping(18)}
				exiting={FadeOutUp.duration(180)}
				layout={LinearTransition.springify()}
				style={[
					{
						marginBottom: 8,
						borderRadius: 16,
						backgroundColor: colors.surface,
						borderWidth: 1,
						borderColor: colors.border,
						shadowColor: "#000",
						shadowOpacity: 0.18,
						shadowRadius: 18,
						shadowOffset: { width: 0, height: 8 },
						elevation: 8,
					},
					style,
				]}
			>
				<Pressable
					accessibilityRole={toast.action ? "button" : "alert"}
					accessibilityLabel={[toast.title, toast.description]
						.filter(Boolean)
						.join(". ")}
					onPress={() => {
						toast.action?.onPress();
						dismiss(toast.id);
					}}
					className="flex-row items-center gap-3 px-4 py-3"
				>
					<Ionicons name={icons[toast.tone]} size={20} color={tint} />
					<View className="flex-1">
						<Text variant="label" numberOfLines={1}>
							{toast.title}
						</Text>
						{toast.description ? (
							<Text variant="caption" tone="muted" numberOfLines={2}>
								{toast.description}
							</Text>
						) : null}
					</View>
					{toast.action ? (
						<Text variant="label" tone="accent">
							{toast.action.label}
						</Text>
					) : null}
				</Pressable>
			</Animated.View>
		</GestureDetector>
	);
}

export function Toaster() {
	const toasts = useToastStore((state) => state.toasts);
	const insets = useSafeAreaInsets();
	return (
		<View
			pointerEvents="box-none"
			style={{
				position: "absolute",
				top: insets.top + 8,
				left: 12,
				right: 12,
			}}
		>
			{toasts.map((toast) => (
				<ToastCard key={toast.id} toast={toast} />
			))}
		</View>
	);
}
