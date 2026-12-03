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

async function loadCredential(): Promise<{
	userId: string;
	uploadKey: string;
} | null> {
	const value = await SecureStore.getItemAsync(storageKey);
	return value ? JSON.parse(value) : null;
}
const accuracy = Location.Accuracy.Balanced;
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

async function stopTracking() {
	if (await Location.hasStartedLocationUpdatesAsync(task))
		await Location.stopLocationUpdatesAsync(task);
}

async function startTracking() {
	if (!(await Location.hasStartedLocationUpdatesAsync(task))) {
		await Location.startLocationUpdatesAsync(task, {
			accuracy,
			distanceInterval: 25,
			timeInterval: 15000,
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
			const latest = data?.locations?.at(-1);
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
		const fix =
			(await Location.getLastKnownPositionAsync({ maxAge: 15000 })) ??
			(await Location.getCurrentPositionAsync({ accuracy }));
		await locationUploader.location.publish.mutate({
			uploadKey,
			...sample(fix),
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
		if (
			!(await Location.requestForegroundPermissionsAsync()).granted ||
			!(await Location.requestBackgroundPermissionsAsync()).granted
		)
			throw new Error(
				"Allow background location in device settings to share your location.",
			);
		const fix = await Location.getCurrentPositionAsync({ accuracy });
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
				...sample(fix),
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
