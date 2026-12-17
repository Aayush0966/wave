import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, TextInput, type TextInputProps, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useTheme } from "@/lib/theme";

export function SearchField({
	value,
	onChangeText,
	label,
	...props
}: Omit<TextInputProps, "value" | "onChangeText"> & {
	value: string;
	onChangeText: (value: string) => void;
	label: string;
}) {
	const { colors } = useTheme();
	return (
		<View className="h-12 flex-row items-center gap-2 rounded-full border border-border bg-surface px-4">
			<Ionicons name="search" size={17} color={colors.muted} />
			<TextInput
				accessibilityLabel={label}
				value={value}
				onChangeText={onChangeText}
				placeholderTextColor={colors.subtle}
				selectionColor={colors.accent}
				autoCorrect={false}
				autoCapitalize="none"
				returnKeyType="search"
				className="h-11 flex-1 font-sans text-[15px] text-foreground"
				{...props}
			/>
			{!!value && (
				<Animated.View
					entering={FadeIn.duration(120)}
					exiting={FadeOut.duration(120)}
				>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`Clear ${label.toLowerCase()}`}
						hitSlop={10}
						onPress={() => onChangeText("")}
					>
						<Ionicons name="close-circle" size={18} color={colors.subtle} />
					</Pressable>
				</Animated.View>
			)}
		</View>
	);
}
