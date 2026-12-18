import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { checkForNativeUpdate } from "@/lib/native-update";
import { getUpdateLabel } from "@/lib/update-info";
import { summarizeUpdate, type UpdateCheck } from "@/lib/update-status";
import NativeUpdatePrompt from "./NativeUpdatePrompt";

export default function AppUpdatesSetting() {
	const [checking, setChecking] = useState(false);
	const [result, setResult] = useState<UpdateCheck | null>(null);
	const running = useRef(false);
	const enabled = Platform.OS === "android" && !__DEV__;

	const check = async () => {
		if (!enabled || running.current) return;
		running.current = true;
		setChecking(true);
		try {
			setResult(await checkForNativeUpdate());
		} finally {
			setChecking(false);
			running.current = false;
		}
	};

	const status = !enabled
		? "Updates are unavailable in this build."
		: result
			? summarizeUpdate(result)
			: null;
	return (
		<View className="mt-3 gap-2">
			<View className="flex-row flex-wrap gap-2">
				<Button
					label="Check for updates"
					variant="secondary"
					pending={checking}
					pendingLabel="Checking…"
					disabled={!enabled}
					onPress={() => void check()}
				/>
			</View>
			{status && !checking && (
				<Text
					variant="caption"
					tone={result?.status === "failed" ? "danger" : "muted"}
					accessibilityLiveRegion="polite"
				>
					{status}
				</Text>
			)}
			<Text variant="caption" tone="muted">
				{getUpdateLabel()}
			</Text>
			{Platform.OS === "android" && <NativeUpdatePrompt />}
		</View>
	);
}
