import * as Updates from "expo-updates";
import { useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

const messages = {
	idle: "",
	checking: "Checking for updates…",
	downloading: "Downloading update…",
	current: "You're up to date",
	ready: "Update ready — restart to apply",
	restarting: "Restarting Wave…",
};

export default function AppUpdatesSetting() {
	const { isUpdatePending } = Updates.useUpdates();
	const [phase, setPhase] = useState<keyof typeof messages>("idle");
	const [error, setError] = useState("");
	const running = useRef(false);
	const enabled = Updates.isEnabled && !__DEV__;
	const ready = enabled && (phase === "ready" || isUpdatePending);
	const busy =
		phase === "checking" || phase === "downloading" || phase === "restarting";
	const showRestart = (ready && !busy) || phase === "restarting";

	const check = async () => {
		if (!enabled || running.current) return;
		running.current = true;
		setError("");
		setPhase("checking");
		let downloading = false;
		try {
			const update = await Updates.checkForUpdateAsync();
			if (!update.isAvailable && !update.isRollBackToEmbedded) {
				setPhase("current");
				return;
			}
			downloading = true;
			setPhase("downloading");
			const fetched = await Updates.fetchUpdateAsync();
			if (!fetched.isNew && !fetched.isRollBackToEmbedded) {
				setError("The update couldn’t be downloaded. Please try again.");
				setPhase("idle");
				return;
			}
			setPhase("ready");
		} catch {
			setPhase("idle");
			setError(
				downloading
					? "Couldn’t download the update. Check your connection and try again."
					: "Couldn’t check for updates. Check your connection and try again.",
			);
		} finally {
			running.current = false;
		}
	};

	const restart = async () => {
		if (running.current) return;
		running.current = true;
		setError("");
		setPhase("restarting");
		try {
			await Updates.reloadAsync();
		} catch {
			running.current = false;
			setPhase("ready");
			setError("Couldn’t restart Wave. Try again or close and reopen the app.");
		}
	};

	const status = !enabled
		? "Software updates are unavailable in this build."
		: error || messages[ready && !busy ? "ready" : phase];
	return (
		<View className="mt-3 gap-2">
			<Button
				label={showRestart ? "Restart" : "Check for updates"}
				variant="secondary"
				pending={busy}
				disabled={!enabled}
				onPress={() => void (showRestart ? restart() : check())}
			/>
			{!!status && (
				<Text
					variant="caption"
					tone={error ? "danger" : "muted"}
					accessibilityLiveRegion="polite"
				>
					{status}
				</Text>
			)}
		</View>
	);
}
