import { router } from "expo-router";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";

export function ModalHeader({
	title,
	onClose = () => router.back(),
}: {
	title: string;
	onClose?: () => void;
}) {
	const insets = useSafeAreaInsets();
	// iOS sheets sit below the status bar; Android modals are full screen.
	const top = Platform.OS === "ios" ? 8 : insets.top + 4;
	return (
		<View
			className="flex-row items-center justify-between pr-2 pl-5"
			style={{ paddingTop: top }}
		>
			{Platform.OS === "ios" && (
				<View className="absolute top-2 right-0 left-0 items-center">
					<View className="h-1 w-10 rounded-full bg-border" />
				</View>
			)}
			<Text variant="title" accessibilityRole="header" className="pt-3">
				{title}
			</Text>
			<IconButton icon="close" label="Close" filled onPress={onClose} />
		</View>
	);
}
