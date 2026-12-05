import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Pressable, View } from "react-native";
import { landscapeSource } from "@/components/ui/HorizonLandscape";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { type Appearance, usePreferencesStore } from "@/lib/appearance";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { type AppTheme, appColors, appThemeNames } from "@/lib/theme-colors";
import { toast } from "@/lib/toast";

const themes = Object.keys(appThemeNames) as AppTheme[];

const choices: { value: Appearance; label: string; icon: IconName }[] = [
	{ value: "light", label: "Light", icon: "sunny-outline" },
	{ value: "dark", label: "Dark", icon: "moon-outline" },
	{ value: "system", label: "System", icon: "phone-portrait-outline" },
];

export default function AppearanceSetting() {
	const { colors, dark } = useTheme();
	const appearance = usePreferencesStore((state) => state.appearance);
	const setAppearance = usePreferencesStore((state) => state.setAppearance);
	const appTheme = usePreferencesStore((state) => state.appTheme);
	const setAppTheme = usePreferencesStore((state) => state.setAppTheme);
	return (
		<View className="mt-3 gap-4">
			<View
				accessibilityRole="radiogroup"
				accessibilityLabel="App theme"
				className="gap-2"
			>
				<Text variant="heading" accessibilityRole="header">
					App theme
				</Text>
				<View className="flex-row flex-wrap gap-2">
					{themes.map((theme) => {
						const art = landscapeSource(theme, dark);
						const sample = appColors(theme, dark ? "dark" : "light");
						const selected = appTheme === theme;
						return (
							<Pressable
								key={theme}
								accessibilityRole="radio"
								accessibilityState={{ checked: selected }}
								onPress={() => {
									haptics.tap();
									void setAppTheme(theme).then((saved) => {
										if (!saved) toast.error("Couldn’t save the app theme.");
									});
								}}
								className="min-h-12 flex-row items-center gap-2 rounded-xl border p-1.5 pr-3 active:opacity-75"
								style={{
									borderColor: selected ? colors.accent : colors.border,
									backgroundColor: selected
										? colors.accentSoft
										: colors.surface,
								}}
							>
								{art ? (
									<Image
										source={art}
										style={{ width: 46, height: 42, borderRadius: 7 }}
										contentFit="cover"
										contentPosition={{ top: "65%" }}
									/>
								) : (
									<View
										className="h-6 w-6 items-center justify-center rounded-full border"
										style={{
											backgroundColor: sample.surface,
											borderColor: sample.border,
										}}
									>
										<View
											className="h-3.5 w-3.5 rounded-full"
											style={{ backgroundColor: sample.accent }}
										/>
									</View>
								)}
								<Text variant="label">
									{theme === "wave"
										? dark
											? "Wave · Moonrise"
											: "Wave · Koshi"
										: appThemeNames[theme]}
								</Text>
								{selected && (
									<Ionicons
										name="checkmark"
										size={16}
										color={colors.accentInk}
									/>
								)}
							</Pressable>
						);
					})}
				</View>
			</View>
			<View className="gap-2">
				<Text variant="label" tone="muted">
					Color mode
				</Text>
				<View
					accessibilityRole="radiogroup"
					accessibilityLabel="Color mode"
					className="flex-row gap-2"
				>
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
			</View>
		</View>
	);
}
