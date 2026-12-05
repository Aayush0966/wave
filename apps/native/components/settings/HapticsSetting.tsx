import { Switch, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { usePreferencesStore } from "@/lib/appearance";
import { useTheme } from "@/lib/theme";

export default function HapticsSetting() {
	const { colors } = useTheme();
	const enabled = usePreferencesStore((state) => state.hapticsEnabled);
	const setEnabled = usePreferencesStore((state) => state.setHapticsEnabled);
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">Haptic feedback</Text>
				<Text variant="caption" tone="muted">
					Feel a light vibration when sending messages or using chat gestures.
				</Text>
			</View>
			<Switch
				accessibilityLabel="Haptic feedback"
				value={enabled}
				onValueChange={setEnabled}
				trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
				ios_backgroundColor={colors.raised}
			/>
		</View>
	);
}
