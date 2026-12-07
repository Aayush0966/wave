import * as Updates from "expo-updates";
import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { describeError, logError } from "@/lib/logger";
import { checkForNativeUpdate } from "@/lib/native-update";
import { checkForOtaUpdate } from "@/lib/ota-update";
import { getUpdateLabel } from "@/lib/update-info";
import { summarizeUpdates, type UpdateCheck } from "@/lib/update-status";
import NativeUpdatePrompt from "./NativeUpdatePrompt";

export default function AppUpdatesSetting() {
	const { isChecking, isDownloading, isRestarting, isUpdatePending } =
		Updates.useUpdates();
	const [phase, setPhase] = useState<"checking" | "restarting" | null>(null);
	const [results, setResults] = useState<{
		native: UpdateCheck;
		ota: UpdateCheck;
	} | null>(null);
	const [restartFailed, setRestartFailed] = useState(false);
	const running = useRef(false);
	const otaEnabled = Updates.isEnabled && !__DEV__;
	const enabled = otaEnabled || (Platform.OS === "android" && !__DEV__);
	const ready =
		otaEnabled && (results?.ota.status === "ready" || isUpdatePending);

	const check = async () => {
		if (
			!enabled ||
			running.current ||
			isDownloading ||
			isChecking ||
			isRestarting
		)
			return;
		running.current = true;
		setRestartFailed(false);
		setPhase("checking");
		try {
			const [native, ota] = await Promise.all([
				checkForNativeUpdate(),
				checkForOtaUpdate(),
			]);
			setResults({ native, ota });
		} finally {
			setPhase(null);
			running.current = false;
		}
	};
	const restart = async () => {
		if (running.current || isDownloading || isChecking || isRestarting) return;
		running.current = true;
		setRestartFailed(false);
		setPhase("restarting");
		try {
			await Updates.reloadAsync();
		} catch (error) {
			logError("updates", "OTA restart failed", describeError(error));
			setRestartFailed(true);
		} finally {
			setPhase(null);
			running.current = false;
		}
	};
	const checking = phase === "checking" || isChecking || isDownloading;
	const restarting = phase === "restarting" || isRestarting;
	const status = !enabled
		? "Updates are unavailable in this build."
		: restartFailed
			? "Couldn’t restart Wave. Try again or close and reopen the app."
			: results
				? summarizeUpdates(
						results.native,
						isUpdatePending ? { status: "ready" } : results.ota,
					)
				: ready
					? "Update ready. Restart to apply it."
					: null;
	return (
		<View className="mt-3 gap-2">
			<View className="flex-row flex-wrap gap-2">
				<Button
					label="Check for updates"
					variant="secondary"
					pending={checking}
					pendingLabel={isDownloading ? "Downloading…" : "Checking…"}
					disabled={!enabled || restarting}
					onPress={() => void check()}
				/>
				{ready && (
					<Button
						label="Restart"
						pending={restarting}
						disabled={checking}
						onPress={() => void restart()}
					/>
				)}
			</View>
			{status && !checking && !restarting && (
				<Text
					variant="caption"
					tone={
						restartFailed ||
						results?.ota.status === "failed" ||
						results?.native.status === "failed"
							? "danger"
							: "muted"
					}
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
