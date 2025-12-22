import { forwardRef, useState } from "react";
import {
	TextInput,
	type TextInputInstance,
	type TextInputProps,
	View,
} from "react-native";
import { useTheme } from "@/lib/theme";
import { Text } from "./Text";

/** Labelled input whose border carries focus and error state, so neither depends on color alone. */
export const TextField = forwardRef<
	TextInputInstance,
	TextInputProps & { label: string; error?: string | null }
>(function TextField({ label, error, onFocus, onBlur, ...props }, ref) {
	const { colors } = useTheme();
	const [focused, setFocused] = useState(false);
	return (
		<View className="gap-1.5">
			<Text variant="label" tone="muted">
				{label}
			</Text>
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
				className={`h-[52px] rounded-md bg-surface px-4 font-sans text-base text-foreground ${error ? "border-2 border-danger" : focused ? "border-2 border-accent" : "border border-border"}`}
				{...props}
			/>
			{!!error && (
				<Text variant="caption" tone="danger" accessibilityRole="alert">
					{error}
				</Text>
			)}
		</View>
	);
});
