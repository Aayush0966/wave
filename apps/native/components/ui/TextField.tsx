import { forwardRef, useState } from "react";
import {
	TextInput,
	type TextInputInstance,
	type TextInputProps,
	View,
} from "react-native";
import { useTheme } from "@/lib/theme";
import { IconButton } from "./IconButton";
import { Text } from "./Text";

/** Labelled input whose border carries focus and error state, so neither depends on color alone. */
export const TextField = forwardRef<
	TextInputInstance,
	TextInputProps & {
		label: string;
		error?: string | null;
		passwordToggle?: boolean;
	}
>(function TextField(
	{
		label,
		error,
		onFocus,
		onBlur,
		secureTextEntry,
		passwordToggle,
		style,
		...props
	},
	ref,
) {
	const { colors } = useTheme();
	const [focused, setFocused] = useState(false);
	const [passwordVisible, setPasswordVisible] = useState(false);
	return (
		<View className="gap-1.5">
			<Text variant="label" tone="muted">
				{label}
			</Text>
			<View>
				<TextInput
					ref={ref}
					accessibilityLabel={label}
					placeholderTextColor={colors.subtle}
					selectionColor={colors.accent}
					onFocus={(event) => {
						setFocused(true);
						onFocus?.(event);
					}}
					onBlur={(event) => {
						setFocused(false);
						onBlur?.(event);
					}}
					className={`h-[54px] rounded-[20px] bg-surface px-5 font-sans text-base text-foreground ${error ? "border-2 border-danger" : focused ? "border-2 border-accent" : "border border-border"}`}
					{...props}
					secureTextEntry={secureTextEntry && !passwordVisible}
					style={passwordToggle ? [style, { paddingEnd: 56 }] : style}
				/>
				{passwordToggle && (
					<View className="absolute end-1 top-1">
						<IconButton
							icon={passwordVisible ? "eye-off-outline" : "eye-outline"}
							label={passwordVisible ? "Hide password" : "Show password"}
							tone="muted"
							onPress={() => setPasswordVisible((visible) => !visible)}
						/>
					</View>
				)}
			</View>
			{!!error && (
				<Text variant="caption" tone="danger" accessibilityRole="alert">
					{error}
				</Text>
			)}
		</View>
	);
});
