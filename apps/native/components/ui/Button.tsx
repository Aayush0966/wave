import { ActivityIndicator, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";

const variants = {
	primary: { box: "bg-bubble-own", text: "onAccent" },
	secondary: { box: "bg-raised", text: "default" },
	danger: { box: "bg-danger/10", text: "danger" },
	ghost: { box: "", text: "accent" },
} as const;

export function Button({
	label,
	pendingLabel,
	onPress,
	variant = "primary",
	pending = false,
	disabled = false,
	compact = false,
}: {
	label: string;
	pendingLabel?: string;
	onPress: () => void;
	variant?: keyof typeof variants;
	pending?: boolean;
	disabled?: boolean;
	compact?: boolean;
}) {
	const { colors } = useTheme();
	const style = variants[variant];
	const inactive = disabled || pending;
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityState={{ disabled: inactive, busy: pending }}
			disabled={inactive}
			onPress={onPress}
			style={{ opacity: disabled && !pending ? 0.45 : 1 }}
		>
			<View
				className={`flex-row items-center justify-center gap-2 rounded-full ${compact ? "h-10 px-4" : "h-[52px] px-5"} ${style.box}`}
			>
				{pending && (
					<ActivityIndicator
						size="small"
						color={
							variant === "primary"
								? colors.bubbleOwnForeground
								: variant === "danger"
									? colors.danger
									: colors.accent
						}
					/>
				)}
				<Text variant={compact ? "label" : "heading"} tone={style.text}>
					{pending && pendingLabel ? pendingLabel : label}
				</Text>
			</View>
		</PressableScale>
	);
}
