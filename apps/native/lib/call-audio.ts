import { requireOptionalNativeModule } from "expo";
import { setAudioModeAsync } from "expo-audio";
import { PermissionsAndroid, Platform } from "react-native";
import { describeError, logWarn } from "./logger";

export type CallAudioRoute = {
	id: string;
	name: string;
	kind: "phone" | "speaker" | "bluetooth" | "headset";
	selected: boolean;
};

const nativeRoutes = requireOptionalNativeModule<{
	routes(): Promise<CallAudioRoute[]>;
	select(id: string): Promise<boolean>;
	clear(): Promise<void>;
}>("WaveCallAudio");

let pending = Promise.resolve();

function queue(change: () => Promise<void>) {
	pending = pending.catch(() => {}).then(change);
	return pending;
}

export function startCallAudio(speaker: boolean, abort: AbortSignal) {
	return queue(async () => {
		if (abort.aborted) return;
		await setAudioModeAsync({
			allowsRecording: true,
			playsInSilentMode: true,
			shouldRouteThroughEarpiece: !!nativeRoutes || !speaker,
		});
		if (nativeRoutes && !abort.aborted && speaker) {
			try {
				const routes = await nativeRoutes.routes();
				if (
					!abort.aborted &&
					!routes.some(
						(route) =>
							route.selected &&
							(route.kind === "bluetooth" || route.kind === "headset"),
					)
				) {
					await nativeRoutes.select("speaker");
				}
			} catch (error) {
				logWarn(
					"call",
					"Couldn’t set the default video call speaker",
					describeError(error),
				);
			}
		}
	});
}

export function stopCallAudio() {
	return queue(async () => {
		try {
			await nativeRoutes?.clear();
		} finally {
			await setAudioModeAsync({
				allowsRecording: false,
				playsInSilentMode: true,
				shouldRouteThroughEarpiece: false,
			});
		}
	});
}

export function listCallAudioRoutes(
	speaker: boolean,
): Promise<CallAudioRoute[]> {
	return (
		nativeRoutes?.routes() ??
		Promise.resolve([
			{ id: "phone", kind: "phone", name: "Phone", selected: !speaker },
			{ id: "speaker", kind: "speaker", name: "Speaker", selected: speaker },
		])
	);
}

export async function selectCallAudioRoute(
	route: CallAudioRoute,
	abort: AbortSignal,
) {
	if (
		nativeRoutes &&
		route.kind === "bluetooth" &&
		Platform.OS === "android" &&
		Number(Platform.Version) >= 31
	) {
		const permission = PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT;
		if (
			!(await PermissionsAndroid.check(permission)) &&
			(await PermissionsAndroid.request(permission)) !==
				PermissionsAndroid.RESULTS.GRANTED
		) {
			throw new Error(
				"Allow Nearby Devices in Settings to use a Bluetooth headset.",
			);
		}
	}
	return queue(async () => {
		if (abort.aborted) return;
		if (nativeRoutes) {
			if (!(await nativeRoutes.select(route.id))) {
				throw new Error(
					"This audio device is unavailable. Choose another device.",
				);
			}
		} else {
			await setAudioModeAsync({
				allowsRecording: true,
				playsInSilentMode: true,
				shouldRouteThroughEarpiece: route.kind !== "speaker",
			});
		}
	});
}
