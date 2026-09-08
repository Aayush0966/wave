import * as Updates from "expo-updates";
import { describeError, logInfo, logWarn } from "./logger";
import { checkForNativeUpdate } from "./native-update";
import { checkForOtaUpdate } from "./ota-update";
import {
	initTelemetry,
	sendHeartbeat,
	sendPendingErrorReport,
} from "./telemetry";

/** How long after the app finishes loading before background sync runs. */
const IDLE_DELAY_MS = 5_000;

let started = false;
let heartbeatSentFor: string | null = null;

/**
 * Starts the deferred sync runner. Call once the app is fully loaded
 * (RootLayout, when startup status is "ready"): a frame after load plus
 * a short idle delay, it sends the version heartbeat, any queued
 * error report, and runs a silent native update check. Nothing here runs
 * at startup, so launch stays fast. Safe to call again when the session
 * arrives late; only the heartbeat is retried then.
 */
export function startDeferredSync(userId: string | null): void {
	if (!started) {
		started = true;
		// InteractionManager was removed in React Native 0.88, and this
		// runs once startup is already "ready", so waiting a frame plus
		// the idle delay keeps background work off the launch path.
		requestAnimationFrame(() => {
			setTimeout(() => {
				void runDeferredTasks(userId);
			}, IDLE_DELAY_MS);
		});
		return;
	}
	// The session arrived after the runner started (e.g. restored late):
	// the app is already loaded, so send the heartbeat right away.
	if (userId && heartbeatSentFor !== userId) {
		heartbeatSentFor = userId;
		void sendHeartbeat(userId);
	}
}

async function runDeferredTasks(userId: string | null): Promise<void> {
	try {
		await initTelemetry();
		if (userId) {
			heartbeatSentFor = userId;
			await sendHeartbeat(userId);
		}
		await sendPendingErrorReport(userId);
		// Silent check: fills the update offer store if a newer APK exists.
		// Failures are already logged by the update check itself.
		await checkForNativeUpdate();
		// Silent OTA check: download any update, then restart straight into
		// it — no tap on Restart in Settings needed. Only a freshly
		// downloaded update reports "ready": an update that previously
		// failed to start reports "failed", so this can never reload-loop.
		const ota = await checkForOtaUpdate();
		if (ota.status === "ready") {
			logInfo("updates", "OTA update downloaded — restarting into it");
			await Updates.reloadAsync();
		}
	} catch (error) {
		logWarn("telemetry", "Deferred sync failed", describeError(error));
	}
}
