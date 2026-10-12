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
			<View className="mb-5 h-[104px] w-[84px] items-center justify-end rounded-t-[42px] rounded-b-[18px] bg-accent-soft pb-7">
				<Ionicons name={icon} size={30} color={colors.accentInk} />
			</View>
			<Text variant="title" className="text-center">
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
