import {
	getRecordingPermissionsAsync,
	requestRecordingPermissionsAsync,
} from "expo-audio";
import { storage } from "./storage";

const promptKey = "wave-microphone-requested";
let requested = false;
let checking: ReturnType<typeof getRecordingPermissionsAsync> | undefined;

export function ensureMicrophonePermission() {
	checking ??= (async () => {
		const permission = await getRecordingPermissionsAsync();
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
