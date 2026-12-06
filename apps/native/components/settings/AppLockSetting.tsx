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
	const [method, setMethod] = useState<LockMethod | null>(null);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		void lockMethod()
			.then(setMethod)
			.catch(() => setMethod({ available: false, label: "App lock" }));
	}, []);
	if (Platform.OS === "web") return null;
	const label = method?.label ?? "Face unlock";
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">Lock with {label}</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					{method && !method.available
						? "Set up face unlock, a fingerprint or a screen lock on this phone first."
						: "Ask for your face, fingerprint or PIN when you open Wave or come back to it after 30 seconds."}
				</Text>
			</View>
			<Switch
				accessibilityLabel={`Lock with ${label}`}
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
