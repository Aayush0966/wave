import { useEffect, useState } from "react";
import { Platform, Switch, View } from "react-native";
import { Text } from "@/components/ui/Text";
import {
	type LockMethod,
	lockMethod,
	setAppLockEnabled,
	useAppLock,
} from "@/lib/app-lock";
import { useTheme } from "@/lib/theme";

export default function AppLockSetting() {
	const { colors } = useTheme();
	const enabled = useAppLock((state) => state.enabled);
	const error = useAppLock((state) => state.error);
	const [method, setMethod] = useState<LockMethod | null>(null);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		void lockMethod()
			.then(setMethod)
			.catch(() => setMethod({ available: false, label: "App lock" }));
	}, []);
	if (Platform.OS === "web") return null;
	const label = method?.label ?? "Screen lock";
	const title = method?.available ? `Lock with ${label}` : "App lock";
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">{title}</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					{method?.needsBuild
						? "Install the latest Wave build to use app lock on this device."
						: method && !method.available
							? "Set up a screen lock in your device settings to use app lock."
							: "Require your face, fingerprint or PIN when you open Wave or return to it."}
				</Text>
				{error && (
					<Text variant="caption" tone="danger" accessibilityRole="alert">
						{error}
					</Text>
				)}
			</View>
			<Switch
				accessibilityLabel={title}
				value={!!enabled}
				disabled={busy || !method?.available}
				onValueChange={(next) => {
					setBusy(true);
					void setAppLockEnabled(next).finally(() => setBusy(false));
				}}
				trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
				thumbColor="#FFFFFF"
				ios_backgroundColor={colors.raised}
			/>
		</View>
	);
}
