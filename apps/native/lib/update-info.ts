import * as Updates from "expo-updates";

/**
 * Short human-readable label for the build/update currently running on
 * this device, so the user can tell which update they actually have.
 * Uses the expo-updates runtime values (never hardcoded): the update's
 * own UUID for an OTA launch, or "Embedded build" for the bundle baked
 * into the APK. The first 8 chars of the update UUID are enough to match
 * it against the update shown on the Expo dashboard.
 */
export function getUpdateLabel(): string {
	try {
		if (Updates.isEmbeddedLaunch) return "Embedded build";
		const id = Updates.updateId ?? "";
		const short = id ? id.slice(0, 8) : "unknown";
		const channel = Updates.channel ?? "";
		return `Update ${short}${channel ? ` • ${channel}` : ""}`;
	} catch {
		return "Update unknown";
	}
}
