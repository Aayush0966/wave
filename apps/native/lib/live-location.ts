import { isRunningInExpoGo } from "expo";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { apiClient, locationUploader } from "./api-client";

const task = "wave-live-location";
const storageKey = "wave.location.upload";
const keyOptions = {
	keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export type LocationSample = {
	latitude: number;
	longitude: number;
	sampledAt: string;
	accuracy?: number | null;
};

async function loadCredential(): Promise<{
	userId: string;
	uploadKey: string;
} | null> {
	const value = await SecureStore.getItemAsync(storageKey);
	return value ? JSON.parse(value) : null;
}

const accuracy = Location.Accuracy.High;
let operations = Promise.resolve();

// A reconnect, OS callback, and a tap on Stop can arrive together.
function serialize<T>(work: () => Promise<T>) {
	const operation = operations.then(work);
	operations = operation.then(
		() => {},
		() => {},
	);
	return operation;
}

function sample(location: Location.LocationObject) {
	return {
		latitude: location.coords.latitude,
		longitude: location.coords.longitude,
		sampledAt: new Date(location.timestamp).toISOString(),
	};
}

export function pickBestLocation(
	locations: Location.LocationObject[] | undefined,
): Location.LocationObject | undefined {
	if (!locations?.length) return undefined;
	const valid = locations
		.filter(
			(item) =>
				Number.isFinite(item.coords.latitude) &&
				Number.isFinite(item.coords.longitude),
		)
		.sort((a, b) => b.timestamp - a.timestamp);
	if (!valid.length) return undefined;
	const precise = valid.find(
		(item) => item.coords.accuracy != null && item.coords.accuracy <= 100,
	);
	if (precise) return precise;
	const usable = valid.find(
		(item) => item.coords.accuracy != null && item.coords.accuracy <= 500,
	);
	return usable ?? valid[0];
}

export function hasPreciseLocationPermission(
	permission: Location.LocationPermissionResponse,
) {
	return permission.granted && permission.android?.accuracy !== "coarse";
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string) {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(label)), ms);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}

/** Fetches a fresh GPS-grade fix, falling back to Balanced or a recent high-accuracy cache only if needed. */
export async function getAccurateCurrentPosition(): Promise<LocationSample> {
	let fix: Location.LocationObject | null = null;
	try {
		fix = await withTimeout(
			Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.High,
			}),
			9000,
			"High-accuracy GPS timed out",
		);
	} catch {
		try {
			fix = await withTimeout(
				Location.getCurrentPositionAsync({
					accuracy: Location.Accuracy.Balanced,
				}),
				6000,
				"Location lookup timed out",
			);
		} catch {
			fix = await Location.getLastKnownPositionAsync({
				maxAge: 30_000,
				requiredAccuracy: 150,
			});
		}
	}
	if (!fix) {
		throw new Error(
			"Couldn’t get your current GPS position. Make sure Location is turned on.",
		);
	}
	return {
		...sample(fix),
		accuracy: fix.coords.accuracy,
	};
}

async function stopTracking() {
	if (await Location.hasStartedLocationUpdatesAsync(task))
		await Location.stopLocationUpdatesAsync(task);
}

async function startTracking() {
	if (!(await Location.hasStartedLocationUpdatesAsync(task))) {
		await Location.startLocationUpdatesAsync(task, {
			accuracy,
			distanceInterval: 15,
			timeInterval: 10000,
			showsBackgroundLocationIndicator: true,
			foregroundService: {
				notificationTitle: "Wave is sharing your location",
				notificationBody: "Open the conversation to stop sharing.",
			},
		});
	}
}

if (Platform.OS !== "web") {
	TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
		task,
		async ({ data, error }) => {
			const latest = pickBestLocation(data?.locations);
			if (error || !latest) return;
			await serialize(async () => {
				const credential = await loadCredential();
				const uploadKey = credential?.uploadKey;
				if (!uploadKey) return stopTracking();
				const active = await locationUploader.location.publish.mutate({
					uploadKey,
					...sample(latest),
				});
				if (!active) await stopTracking();
			}).catch(() => {
				/* The next fix or reconnect will retry. */
			});
		},
	);
}

async function reconcile(userId: string, refresh: boolean) {
	const credential = await loadCredential();
	if (!credential || credential.userId !== userId) return stopTracking();
	const { uploadKey } = credential;
	if (!(await apiClient.location.deviceActive.mutate({ uploadKey })))
		return stopTracking();
	if (!(await Location.getBackgroundPermissionsAsync()).granted)
		return stopTracking();
	await startTracking();
	if (refresh) {
		const fix = await getAccurateCurrentPosition();
		await locationUploader.location.publish.mutate({
			uploadKey,
			latitude: fix.latitude,
			longitude: fix.longitude,
			sampledAt: fix.sampledAt,
		});
	}
}

export const refreshLiveLocation = (userId: string) =>
	serialize(() => reconcile(userId, true));

export const releaseLocationDevice = () =>
	serialize(async () => {
		const credential = await loadCredential();
		if (!credential) return;
		await apiClient.location.stopDevice.mutate({
			uploadKey: credential.uploadKey,
		});
		await stopTracking();
		await SecureStore.deleteItemAsync(storageKey);
	});

export function shareLiveLocation(
	userId: string,
	chatId: string,
	duration: "month" | "forever",
) {
	return serialize(async () => {
		if (isRunningInExpoGo() || !(await TaskManager.isAvailableAsync()))
			throw new Error("Background location requires a native Wave build.");
		const foreground = await Location.requestForegroundPermissionsAsync();
		if (!foreground.granted)
			throw new Error(
				"Allow location access in device settings to share your location.",
			);
		if (!hasPreciseLocationPermission(foreground))
			throw new Error(
				"Please enable Precise location for Wave in device settings so your exact position can be shared.",
			);
		if (!(await Location.requestBackgroundPermissionsAsync()).granted)
			throw new Error(
				"Allow background location in device settings to share your location.",
			);
		const fix = await getAccurateCurrentPosition();
		const credential = await loadCredential();
		const uploadKey =
			credential?.userId === userId
				? credential.uploadKey
				: Crypto.randomUUID();
		if (uploadKey !== credential?.uploadKey)
			await SecureStore.setItemAsync(
				storageKey,
				JSON.stringify({ userId, uploadKey }),
				keyOptions,
			);
		await startTracking();
		try {
			await apiClient.location.start.mutate({
				chatId,
				duration,
				uploadKey,
				latitude: fix.latitude,
				longitude: fix.longitude,
				sampledAt: fix.sampledAt,
			});
		} catch (error) {
			await reconcile(userId, false).catch(() => {});
			throw error;
		}
	});
}

export async function stopSharingLocation(userId: string, chatId: string) {
	// Revocation must not wait for a slow GPS fix.
	await apiClient.location.stop.mutate({ chatId });
	await serialize(() => reconcile(userId, false));
}
