import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { useTheme } from "@/lib/theme";
import { PressableScale } from "./PressableScale";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function IconButton({
	icon,
	label,
	onPress,
	disabled,
	tone = "default",
	size = 22,
	filled = false,
	solid = false,
	compact = false,
}: {
	icon: IconName;
	label: string;
	onPress: () => void;
	disabled?: boolean;
	tone?: "default" | "muted" | "accent" | "danger" | "onMedia";
	size?: number;
	filled?: boolean;
	solid?: boolean;
	compact?: boolean;
}) {
	const { colors } = useTheme();
	const color = {
		default: colors.foreground,
		muted: colors.muted,
		accent: colors.accent,
		danger: colors.danger,
		onMedia: "#FFFFFF",
	}[tone];
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			hitSlop={6}
			scaleTo={0.96}
			style={{ opacity: disabled ? 0.4 : 1 }}
		>
			<View
				style={solid ? { backgroundColor: colors.bubbleOwn } : undefined}
				className={`h-11 ${compact ? "w-9" : "w-11"} items-center justify-center rounded-full ${filled ? "bg-raised" : ""}`}
			>
				<Ionicons
					name={icon}
					size={size}
					color={solid ? colors.bubbleOwnForeground : color}
				/>
			</View>
		</PressableScale>
	);
}
