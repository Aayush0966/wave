import * as Updates from "expo-updates";
import { useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { checkForNativeUpdate, useNativeUpdate } from "@/lib/native-update";
import { logError, logInfo } from "@/lib/logger";
import { getUpdateLabel } from "@/lib/update-info";
import { Text } from "@/components/ui/Text";

const messages = {
	idle: "",
	checking: "Checking for updates…",
	downloading: "Downloading update…",
	current: "You're up to date",
	ready: "Update ready — restart to apply",
	restarting: "Restarting Wave…",
};

// expo-updates throws Errors whose message carries the real reason,
// including the updates server's own error body. The old code swallowed
// that and always blamed the connection, so a server/config problem
// looked like being offline. Surface the real reason instead.
function describeUpdateError(error: unknown, downloading: boolean): string {
	const raw =
		error instanceof Error
			? error.message
			: typeof error === "string"
				? error
				: "";
	const message = raw.replace(/\s+/g, " ").trim().slice(0, 240);
	const lower = message.toLowerCase();
	if (lower.includes("no branches linked to the channel")) {
		return (
			"Updates aren\u2019t set up for this build yet \u2014 no update branch is " +
			"linked to its channel. Publish an update for this project, then try again."
		);
	}
	if (
		!message ||
		lower.includes("network") ||
		lower.includes("connection") ||
		lower.includes("timed out") ||
		lower.includes("timeout") ||
		lower.includes("unable to resolve") ||
		lower.includes("enotfound") ||
		lower.includes("econn") ||
		lower.includes("offline")
	) {
		return downloading
			? "Couldn\u2019t download the update. Check your connection and try again."
			: "Couldn\u2019t check for updates. Check your connection and try again.";
	}
	return downloading
		? `Couldn\u2019t download the update: ${message}`
		: `Couldn\u2019t check for updates: ${message}`;
}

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
			// A manual check covers both kinds of update: a newer APK build
			// shows its own download prompt, and the OTA check below handles
			// the JavaScript update. Manual checks re-offer a build that was
			// dismissed before.
			await checkForNativeUpdate({ manual: true });
			const update = await Updates.checkForUpdateAsync();
			if (!update.isAvailable && !update.isRollBackToEmbedded) {
				// If the native check found a newer build, its download
				// prompt is showing — don't claim everything is up to date.
				setPhase(
					useNativeUpdate.getState().offer ? "idle" : "current",
				);
				logInfo("updates", "OTA check: app is up to date");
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
			logInfo("updates", "OTA update downloaded — restart to apply");
		} catch (error) {
			setPhase("idle");
			logError(
				"updates",
				downloading ? "OTA download failed" : "OTA check failed",
				error instanceof Error ? error.message : String(error),
			);
			setError(describeUpdateError(error, downloading));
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
		} catch (error) {
			running.current = false;
			logError(
				"updates",
				"OTA restart failed",
				error instanceof Error ? error.message : String(error),
			);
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
			<Text variant="caption" tone="muted">
				{getUpdateLabel()}
			</Text>
		</View>
	);
}
