import {
	getRecordingPermissionsAsync,
	requestRecordingPermissionsAsync,
} from "expo-audio";
import { storage } from "./storage";

const promptKey = "wave-microphone-requested";
let requested = false;
let checking: ReturnType<typeof getRecordingPermissionsAsync> | undefined;

// Begin only the read-only permission check on touch down. A cancelled
// tap never prompts or opens the microphone.
let warm:
	| { at: number; check: ReturnType<typeof getRecordingPermissionsAsync> }
	| undefined;
export function warmMicrophonePermission() {
	const check = getRecordingPermissionsAsync();
	warm = { at: performance.now(), check };
	void check.catch(() => {
		if (warm?.check === check) warm = undefined;
	});
}

export function ensureMicrophonePermission() {
	checking ??= (async () => {
		const cached = warm;
		warm = undefined;
		const permission = await (cached && performance.now() - cached.at < 600
			? cached.check
			: getRecordingPermissionsAsync());
		if (permission.granted || !permission.canAskAgain || requested)
			return permission;
		if ((await storage.get(promptKey)) === "yes") return permission;
		const result = await requestRecordingPermissionsAsync();
		requested = true;
		await storage.set(promptKey, "yes");
		return result;
	})().finally(() => {
		checking = undefined;
	});
	return checking;
}
