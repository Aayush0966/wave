import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { type Appearance, usePreferencesStore } from "@/lib/appearance";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";

const choices: { value: Appearance; label: string; icon: IconName }[] = [
	{ value: "light", label: "Light", icon: "sunny-outline" },
	{ value: "dark", label: "Dark", icon: "moon-outline" },
	{ value: "system", label: "System", icon: "phone-portrait-outline" },
];

export default function AppearanceSetting() {
	const { colors } = useTheme();
	const appearance = usePreferencesStore((state) => state.appearance);
	const setAppearance = usePreferencesStore((state) => state.setAppearance);
	return (
		<View accessibilityRole="radiogroup" className="mt-3 flex-row gap-2">
			{choices.map(({ value, label, icon }) => {
				const selected = appearance === value;
				return (
					<Pressable
						key={value}
						accessibilityRole="radio"
						accessibilityState={{ checked: selected }}
						onPress={() => {
							haptics.tap();
							setAppearance(value);
						}}
						className={`h-20 flex-1 items-center justify-center gap-1.5 rounded-md ${selected ? "border-2 border-accent bg-accent-soft" : "border border-border bg-surface"}`}
					>
						<Ionicons
							name={icon}
							size={20}
							color={selected ? colors.accentInk : colors.muted}
						/>
						<Text variant="label" tone={selected ? "accent" : "muted"}>
							{label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}
