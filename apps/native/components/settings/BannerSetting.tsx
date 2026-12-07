import { useState } from "react";
import { Linking, Platform, Switch, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
	retryPushRegistration,
	usePushStatus,
} from "@/hooks/useMobileServices";
import { usePreferencesStore } from "@/lib/appearance";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const pushStatusText = {
	checking: "Checking push notifications…",
	registered: "This device is registered for push notifications.",
	"permission-required": "Allow Wave notifications in device settings.",
	"channel-disabled":
		"Turn on the Messages notification category in device settings.",
	"native-build-required":
		"Push notifications require an installed Wave build.",
	"server-update-required":
		"The Wave server needs an update to enable push notifications.",
	"firebase-config-required":
		"This Android build is missing its Firebase configuration.",
	unavailable:
		"Couldn’t register this device. Wave will retry when it reconnects.",
};

export default function BannerSetting() {
	const { colors } = useTheme();
	const enabled = usePreferencesStore((state) => state.bannersEnabled);
	const setEnabled = usePreferencesStore((state) => state.setBannersEnabled);
	const pushStatus = usePushStatus((state) => state.status);
	const [testFeedback, setTestFeedback] = useState<{
		ok: boolean;
		message: string;
	} | null>(null);
	const sendTest = trpc.push.sendTest.useMutation({
		onSuccess: (result) => setTestFeedback(result),
		onError: (error) =>
			setTestFeedback({
				ok: false,
				message:
					error.data?.code === "UNAUTHORIZED"
						? "Sign in again to send a test notification."
						: "Couldn’t send a test notification. Try again.",
			}),
	});
	return (
		<>
			<View className="flex-row items-center justify-between gap-4">
				<View className="flex-1">
					<Text variant="heading">Message banners</Text>
					<Text variant="caption" tone="muted" className="mt-0.5">
						Show a banner when a message arrives in another chat while the app
						is open. Muted chats stay quiet.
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
			{Platform.OS !== "web" && (
				<View className="mt-3 gap-2">
					<Text variant="caption" tone="muted">
						{pushStatusText[pushStatus]}
					</Text>
					<View className="flex-row flex-wrap items-center gap-3">
						<Text
							variant="label"
							tone="accent"
							accessibilityRole="button"
							onPress={() =>
								void Linking.openSettings().catch(() =>
									toast.error("Could not open device settings."),
								)
							}
						>
							Device notification settings
						</Text>
						{(pushStatus === "unavailable" ||
							pushStatus === "server-update-required" ||
							pushStatus === "checking") && (
							<Button
								label="Retry registration"
								variant="secondary"
								compact
								pending={pushStatus === "checking"}
								onPress={retryPushRegistration}
							/>
						)}
						{pushStatus === "registered" && (
							<Button
								label="Send test push"
								pendingLabel="Sending in 5 seconds…"
								variant="secondary"
								compact
								pending={sendTest.isPending}
								onPress={() => {
									setTestFeedback({
										ok: true,
										message:
											"Wave will send a test notification in 5 seconds. You can lock your phone now.",
									});
									sendTest.mutate();
								}}
							/>
						)}
					</View>
					{testFeedback && (
						<Text
							variant="caption"
							tone={testFeedback.ok ? "accent" : "danger"}
							accessibilityRole="alert"
						>
							{testFeedback.message}
						</Text>
					)}
				</View>
			)}
		</>
	);
}
