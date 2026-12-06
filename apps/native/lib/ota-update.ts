import * as Updates from "expo-updates";
import { describeError, logError, logWarn } from "./logger";
import type { UpdateCheck } from "./update-status";

let checking: Promise<UpdateCheck> | undefined;

async function check(): Promise<UpdateCheck> {
	let downloading = false;
	try {
		const update = await Updates.checkForUpdateAsync();
		if (!update.isAvailable && !update.isRollBackToEmbedded) {
			switch (update.reason) {
				case "noUpdateAvailableOnServer":
					return { status: "current" };
				case "updateRejectedBySelectionPolicy":
					return {
						status: "notice",
						message: "No newer software update can be applied to this build.",
					};
				case "updatePreviouslyFailed":
					logWarn(
						"updates",
						"Expo skipped an update that previously failed to start",
					);
					return {
						status: "failed",
						message:
							"The latest software update failed to start. Wave is using a working version.",
					};
				default:
					logWarn(
						"updates",
						"Software update unavailable",
						String(update.reason),
					);
					return {
						status: "failed",
						message: "Wave couldn’t apply the available software update.",
					};
			}
		}
		downloading = true;
		const fetched = await Updates.fetchUpdateAsync();
		if (fetched.isNew || fetched.isRollBackToEmbedded)
			return { status: "ready" };
		throw new Error("Expo did not return a downloaded update");
	} catch (error) {
		const detail = describeError(error);
		logError(
			"updates",
			downloading ? "OTA download failed" : "OTA check failed",
			detail,
		);
		const setup = /no branches linked|not configured|no update url/i.test(
			detail,
		);
		const network =
			/network|timed out|unable to resolve|offline|internet connection/i.test(
				detail,
			);
		const action = downloading
			? "download the software update"
			: "check for a software update";
		return {
			status: "failed",
			message: setup
				? "Software updates aren’t set up for this build."
				: `Couldn’t ${action}. ${network ? "Check your connection and try again." : "Try again in a moment."}`,
		};
	}
}

export function checkForOtaUpdate(): Promise<UpdateCheck> {
	if (!Updates.isEnabled || __DEV__)
		return Promise.resolve({ status: "unsupported" });
	checking ??= check().finally(() => {
		checking = undefined;
	});
	return checking;
}
