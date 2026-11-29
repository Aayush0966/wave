import { Switch, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { usePreferencesStore } from "@/lib/appearance";
import { useTheme } from "@/lib/theme";

export default function BannerSetting() {
	const { colors } = useTheme();
	const enabled = usePreferencesStore((state) => state.bannersEnabled);
	const setEnabled = usePreferencesStore((state) => state.setBannersEnabled);
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">Message banners</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					Show a banner when a message arrives in another chat while the app is
					open. Muted chats stay quiet.
				</Text>
			</View>
			<Switch
				accessibilityLabel="Message banners"
				value={enabled}
				onValueChange={setEnabled}
				trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
				thumbColor="#FFFFFF"
				ios_backgroundColor={colors.raised}
			/>
		</View>
	);
}
