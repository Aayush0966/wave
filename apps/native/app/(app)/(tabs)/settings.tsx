import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform, View } from "react-native";
import PageContent from "@/components/dashboard/PageContent";
import LogoutButton from "@/components/LogoutButton";
import AppearanceSetting from "@/components/settings/AppearanceSetting";
import AppUpdatesSetting from "@/components/settings/AppUpdatesSetting";
import AppLockSetting from "@/components/settings/AppLockSetting";
import BannerSetting from "@/components/settings/BannerSetting";
import BiometricSetting from "@/components/settings/BiometricSetting";
import BlockedPeople from "@/components/settings/BlockedPeople";
import HapticsSetting from "@/components/settings/HapticsSetting";
import TogetherSettings from "@/components/settings/TogetherSettings";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { checkForNativeUpdate } from "@/lib/native-update";
import { pushOnce } from "@/lib/navigation";

function Section({
	title,
	children,
	first = false,
}: {
	title?: string;
	children: React.ReactNode;
	first?: boolean;
}) {
	return (
		<View className={first ? "" : "mt-6 border-border border-t-hairline pt-6"}>
			{title ? (
				<Text variant="label" tone="muted" accessibilityRole="header">
					{title}
				</Text>
			) : null}
			{children}
		</View>
	);
}

export default function SettingsScreen() {
	useFocusEffect(
		useCallback(() => {
			void checkForNativeUpdate();
		}, []),
	);

	return (
		<PageContent
			title="Settings"
			description="Just the essentials."
			keyboardAware
		>
			<Section title="Appearance" first>
				<AppearanceSetting />
			</Section>
			<Section>
				<BannerSetting />
			</Section>
			<Section title="Together">
				<TogetherSettings />
			</Section>
			{Platform.OS !== "web" && (
				<Section>
					<HapticsSetting />
				</Section>
			)}
			<Section title="Blocked people">
				<BlockedPeople />
			</Section>
			{Platform.OS !== "web" && (
				<Section title="Privacy">
					<AppLockSetting />
				</Section>
			)}
			<Section title="Account">
				<BiometricSetting />
				<View className="mt-3">
					<LogoutButton />
				</View>
			</Section>
			{(Platform.OS === "android" || Platform.OS === "ios") && (
				<Section title="App updates">
					<AppUpdatesSetting />
				</Section>
			)}
			<Section title="Diagnostics">
				<Text variant="caption" tone="muted">
					Wave records what it does from startup, so you can see why something
					failed.
				</Text>
				<View className="mt-3">
					<Button
						label="View app logs"
						variant="secondary"
						onPress={() => pushOnce("logs", () => router.push("/logs"))}
					/>
				</View>
			</Section>
			<Text variant="meta" tone="subtle" className="mt-8 text-center">
				Wave {Constants.expoConfig?.version ?? ""}
			</Text>
		</PageContent>
	);
}
