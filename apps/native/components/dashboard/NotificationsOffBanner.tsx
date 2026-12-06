import { Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { enableNotifications, usePushStatus } from "@/hooks/useMobileServices";
import { toast } from "@/lib/toast";

/** Shown while Wave can't notify you, because then messages and calls only arrive with the app open. */
export default function NotificationsOffBanner() {
	const status = usePushStatus((state) => state.status);
	const canAskAgain = usePushStatus((state) => state.canAskAgain);
	if (
		Platform.OS === "web" ||
		(status !== "permission-required" && status !== "channel-disabled")
	)
		return null;
	return (
		<View
			accessibilityRole="alert"
			className="mx-5 mb-2 flex-row items-center gap-3 rounded-md bg-raised px-4 py-3"
		>
			<View className="flex-1">
				<Text variant="label">Notifications are off</Text>
				<Text variant="caption" tone="muted">
					You won’t hear about messages or calls when Wave is closed.
				</Text>
			</View>
			<Button
				label={
					canAskAgain && status === "permission-required"
						? "Turn on"
						: "Settings"
				}
				compact
				onPress={() =>
					void enableNotifications().catch(() =>
						toast.error("Could not open device settings."),
					)
				}
			/>
		</View>
	);
}
