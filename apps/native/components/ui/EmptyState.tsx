import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTheme } from "@/lib/theme";
import type { IconName } from "./IconButton";
import { Text } from "./Text";

export function EmptyState({
	icon,
	title,
	description,
	children,
}: {
	icon: IconName;
	title: string;
	description?: string;
	children?: React.ReactNode;
}) {
	const { colors } = useTheme();
	return (
		<Animated.View
			entering={FadeIn.duration(260)}
			accessibilityRole="summary"
			style={{
				alignItems: "center",
				paddingHorizontal: 32,
				paddingVertical: 56,
			}}
		>
			<View className="mb-4 h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
				<Ionicons name={icon} size={24} color={colors.accentInk} />
			</View>
			<Text variant="heading" className="text-center">
				{title}
			</Text>
			{description && (
				<Text variant="caption" tone="muted" className="mt-1 text-center">
					{description}
				</Text>
			)}
			{children ? <View className="mt-5">{children}</View> : null}
		</Animated.View>
	);
}
