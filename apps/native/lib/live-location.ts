import { TRPCClientError } from "@trpc/client";
import { isRunningInExpoGo } from "expo";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { apiClient, locationUploader } from "./api-client";
import { describeError, logInfo, logWarn } from "./logger";

const task = "wave-live-location";
const storageKey = "wave.location.upload";
const keyOptions = {
	keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export type LocationSample = {
	latitude: number;
	longitude: number;
	sampledAt: string;
	accuracy: number | null;
	speed: number | null;
	heading: number | null;
};

async function loadCredential(): Promise<{
	userId: string;
	uploadKey: string;
} | null> {
	const value = await SecureStore.getItemAsync(storageKey);
	return value ? JSON.parse(value) : null;
}

/** Background tracking: GPS-grade without the extra sensor fusion of navigation mode. */
const accuracy = Location.Accuracy.Highest;
/** Bumped whenever tracking options change, so running shares restart with the new ones. */
const trackingVersion = "4";
const trackingKey = "wave.location.tracking";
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

const finite = (value: number | null | undefined, min: number, max: number) =>
	value != null && Number.isFinite(value) && value >= min && value <= max
		? value
		: null;

export function sample(location: Location.LocationObject): LocationSample {
	const speed = finite(location.coords.speed, 0, 150);
	return {
		latitude: location.coords.latitude,
		longitude: location.coords.longitude,
		sampledAt: new Date(location.timestamp).toISOString(),
		accuracy: finite(location.coords.accuracy, 0, 100_000),
		speed,
		// A heading only means something while moving.
		heading:
			speed != null && speed > 0.5
				? finite(location.coords.heading, 0, 360)
				: null,
	};
}

const accuracyOf = (item: Location.LocationObject) =>
	item.coords.accuracy ?? Number.POSITIVE_INFINITY;

/**
 * The most precise of the newest fixes. A batch can mix GPS and network fixes from the
 * same moment; the sharpest one within a few seconds of the newest wins.
 */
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
	const newest = valid[0];
	if (!newest) return undefined;
	const recent = valid.filter(
		(item) => newest.timestamp - item.timestamp <= 20_000,
	);
	return recent.reduce(
		(best, item) => (accuracyOf(item) < accuracyOf(best) ? item : best),
		newest,
	);
}

export function hasPreciseLocationPermission(
	permission: Location.LocationPermissionResponse,
) {
	return (
		permission.granted &&
		permission.android?.accuracy !== "coarse" &&
		permission.ios?.accuracy !== "reduced"
	);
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

/** Bound requests so a stuck upload can't block later fixes on this phone. */
async function locationRequest<T>(
	request: (signal: AbortSignal) => Promise<T>,
) {
	const controller = new AbortController();
	try {
		return await withTimeout(
			request(controller.signal),
			8000,
			"Location sync timed out.",
		);
	} finally {
		controller.abort();
	}
}

function foregroundPayload({ sampledAt, ...coordinates }: LocationSample) {
	return {
		...coordinates,
		sampleAgeMs: Math.max(0, Date.now() - Date.parse(sampledAt)),
	};
}

/** Android can turn on Google's improved accuracy (Wi-Fi and cell assisted GPS) with one tap. */
async function ensureLocationServices() {
	if (Platform.OS !== "android") return;
	const status = await Location.getProviderStatusAsync().catch(() => null);
	if (status && (!status.gpsAvailable || !status.networkAvailable))
		await Location.enableNetworkProviderAsync().catch(() => {});
}

export type FixOptions = {
	fresh?: boolean;
	approximate?: boolean;
	allowSettingsPrompt?: boolean;
	/** Stop as soon as a fix is this precise, in meters. */
	target?: number;
	/** Give up waiting for better and take the best so far after this long. */
	timeoutMs?: number;
	/** Called each time the fix sharpens, so the UI can show "±12 m" as it improves. */
	onProgress?: (fix: LocationSample) => void;
};

/**
 * Listens to the GPS for a few seconds and keeps the sharpest fix, instead of trusting
 * the first (often network based) answer. Falls back to a coarser fix only if GPS never
 * answers.
 */
export async function getAccurateCurrentPosition({
	target = 15,
	timeoutMs = 12_000,
	fresh = false,
	approximate = false,
	allowSettingsPrompt = false,
	onProgress,
}: FixOptions = {}): Promise<LocationSample> {
	if (allowSettingsPrompt) await ensureLocationServices();
	const startedAt = Date.now();
	if (!fresh) {
		const cached = await Location.getLastKnownPositionAsync({
			maxAge: 10_000,
			requiredAccuracy: target,
		}).catch(() => null);
		if (cached && accuracyOf(cached) <= target) return sample(cached);
	}

	let best: Location.LocationObject | null = null;
	let subscription: Location.LocationSubscription | null = null;
	try {
		best = await new Promise<Location.LocationObject | null>((resolve) => {
			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				resolve(best);
			};
			const timer = setTimeout(finish, timeoutMs);
			Location.watchPositionAsync(
				{
					accuracy: approximate
						? Location.Accuracy.Balanced
						: Location.Accuracy.BestForNavigation,
					timeInterval: 1000,
					distanceInterval: 0,
					mayShowUserSettingsDialog: allowSettingsPrompt,
				},
				(location) => {
					// Ignore cached fixes from before this request.
					if (location.timestamp < startedAt - (fresh ? 0 : 5_000)) return;
					if (!best || accuracyOf(location) <= accuracyOf(best)) {
						best = location;
						onProgress?.(sample(location));
					}
					if (accuracyOf(location) <= target) finish();
				},
				() => finish(),
			).then(
				(watch) => {
					subscription = watch;
					if (settled) watch.remove();
				},
				() => finish(),
			);
		});
	} finally {
		(subscription as Location.LocationSubscription | null)?.remove();
	}
	if (!best) {
		best = await withTimeout(
			Location.getCurrentPositionAsync({
				accuracy: approximate
					? Location.Accuracy.Balanced
					: Location.Accuracy.High,
				mayShowUserSettingsDialog: allowSettingsPrompt,
			}),
			6000,
			"Location lookup timed out",
		).catch(() =>
			fresh
				? null
				: Location.getLastKnownPositionAsync({
						maxAge: 60_000,
						requiredAccuracy: 200,
					}),
		);
	}
	if (!best)
		throw new Error(
			"Couldn’t get your current GPS position. Make sure Location is turned on.",
		);
	return sample(best);
}

async function stopTracking() {
	if (await Location.hasStartedLocationUpdatesAsync(task))
		await Location.stopLocationUpdatesAsync(task);
}

async function startTracking() {
	const running = await Location.hasStartedLocationUpdatesAsync(task);
	const version = await SecureStore.getItemAsync(trackingKey).catch(() => null);
	if (running && version !== trackingVersion)
		await Location.stopLocationUpdatesAsync(task);
	if (!running || version !== trackingVersion) {
		await Location.startLocationUpdatesAsync(task, {
			accuracy,
			// No distance filter: a phone lying still must keep reporting, or the other
			// person sees a stale or "not updating" pin. Android only filters by distance
			// when it's set, so time alone paces updates.
			distanceInterval: 0,
			timeInterval: 15_000,
			// iOS would otherwise pause updates when it thinks you're stationary, and miss you leaving.
			pausesUpdatesAutomatically: false,
			activityType: Location.ActivityType.Other,
			showsBackgroundLocationIndicator: true,
			foregroundService: {
				notificationTitle: "Wave is sharing your location",
				notificationBody: "Tap to open Wave. Manage sharing in your chat.",
			},
		});
		await SecureStore.setItemAsync(trackingKey, trackingVersion).catch(
			() => {},
		);
	}
}

/** Beyond this a background fix is cell-tower grade; try for GPS/Wi-Fi before sending it. */
const COARSE_METERS = 100;
/** A fix that couldn't be uploaded (offline), sent as soon as the network is back. */
let pending: { key: string; fix: LocationSample } | null = null;
let sharpening = false;

/** Background fixes can be cell-only (±1–3 km). Ask the GPS for a few seconds for better. */
async function sharpen(fix: LocationSample): Promise<LocationSample> {
	if (sharpening || fix.accuracy == null || fix.accuracy <= COARSE_METERS)
		return fix;
	sharpening = true;
	try {
		const better = await getAccurateCurrentPosition({
			target: 30,
			timeoutMs: 8_000,
		});
		return better.accuracy != null && better.accuracy < fix.accuracy
			? better
			: fix;
	} catch {
		return fix;
	} finally {
		sharpening = false;
	}
}

async function upload(fix: LocationSample, expectedKey: string) {
	const credential = await loadCredential();
	if (credential?.uploadKey !== expectedKey) return false;
	let active: boolean;
	try {
		active = await locationRequest((signal) =>
			locationUploader.location.publish.mutate(
				{ uploadKey: expectedKey, ...fix },
				{ signal },
			),
		);
	} catch (error) {
		logWarn(
			"location",
			"Location upload failed; will retry",
			describeError(error),
		);
		if (pending?.key !== expectedKey || pending.fix.sampledAt < fix.sampledAt)
			pending = { key: expectedKey, fix };
		throw error;
	}
	if (
		pending?.key === expectedKey &&
		(!active || pending.fix.sampledAt <= fix.sampledAt)
	)
		pending = null;
	if (active) {
		logInfo(
			"location",
			"Shared location updated",
			fix.accuracy == null
				? "accuracy unknown"
				: `±${Math.round(fix.accuracy)} m`,
		);
	} else {
		logInfo("location", "Sharing ended; stopping background tracking");
		await stopTracking();
		await SecureStore.deleteItemAsync(storageKey);
	}
	return active;
}

/** Sends the fix that failed while offline. Safe to call in the background. */
export const flushPendingLocation = () =>
	serialize(async () => {
		const queued = pending;
		if (!queued) return;
		if ((await loadCredential())?.uploadKey !== queued.key) {
			pending = null;
			return;
		}
		await upload(queued.fix, queued.key);
	});

if (Platform.OS !== "web") {
	TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
		task,
		async ({ data, error }) => {
			const latest = pickBestLocation(data?.locations);
			if (error)
				logWarn("location", "Background location error", describeError(error));
			if (error || !latest) return;
			const credential = await loadCredential().catch(() => null);
			if (!credential) return;
			const fix = await sharpen(sample(latest));
			await serialize(() => upload(fix, credential.uploadKey)).catch(() => {
				/* Kept as pending; the next fix or reconnect will retry. */
			});
		},
	);
}

async function restoreBackgroundTracking() {
	try {
		if ((await Location.getBackgroundPermissionsAsync()).granted)
			await startTracking();
		else await stopTracking();
	} catch (error) {
		logWarn(
			"location",
			"Background tracking is unavailable",
			describeError(error),
		);
	}
}

async function reconcile(userId: string) {
	const credential = await loadCredential();
	if (!credential || credential.userId !== userId) return stopTracking();
	const uploadKey = credential.uploadKey;
	if (
		!(await locationRequest((signal) =>
			apiClient.location.deviceActive.mutate({ uploadKey }, { signal }),
		))
	) {
		if (pending?.key === uploadKey) pending = null;
		await stopTracking();
		return;
	}
	await restoreBackgroundTracking();
}

async function publishForeground(
	userId: string,
	fix: LocationSample,
	chatId?: string,
	expectedKey?: string,
) {
	const credential = await loadCredential();
	if (
		credential?.userId !== userId ||
		(expectedKey && credential.uploadKey !== expectedKey)
	)
		return false;
	const { uploadKey } = credential;
	try {
		const chats = await locationRequest((signal) =>
			apiClient.location.refresh.mutate(
				{ uploadKey, chatId, ...foregroundPayload(fix) },
				{ signal },
			),
		);
		return chatId ? chats.includes(chatId) : chats.length > 0;
	} catch (error) {
		// An OTA can arrive before the API deploy. Keep the existing device upload working.
		if (!(error instanceof TRPCClientError) || error.data?.code !== "NOT_FOUND")
			throw error;
		const active = await upload(fix, uploadKey);
		if (!active || !chatId) return active;
		const { own } = await locationRequest((signal) =>
			apiClient.location.status.query({ chatId }, { signal }),
		);
		if (!own || Date.parse(own.sampledAt) < Date.parse(fix.sampledAt))
			throw new Error(
				"The server hasn’t confirmed this chat’s location update.",
			);
		return true;
	}
}

async function refreshForeground(userId: string) {
	const credential = await loadCredential();
	if (credential?.userId !== userId) {
		await serialize(async () => {
			if ((await loadCredential())?.userId !== userId) await stopTracking();
		});
		return;
	}
	if (
		AppState.currentState !== "active" ||
		!(await Location.getForegroundPermissionsAsync()).granted
	)
		return;
	// Acquire the fix outside the write queue so opening the map can publish independently.
	const fix = await getAccurateCurrentPosition({
		timeoutMs: 5_000,
		target: 30,
	});
	await serialize(async () => {
		const synced = await publishForeground(
			userId,
			fix,
			undefined,
			credential.uploadKey,
		);
		if (synced) await restoreBackgroundTracking();
		else if ((await loadCredential())?.uploadKey === credential.uploadKey) {
			if (pending?.key === credential.uploadKey) pending = null;
			await stopTracking();
			await SecureStore.deleteItemAsync(storageKey);
		}
	});
}

let foregroundRefresh: { userId: string; work: Promise<void> } | undefined;

export function refreshLiveLocation(userId: string) {
	if (foregroundRefresh?.userId === userId) return foregroundRefresh.work;
	const work = refreshForeground(userId).finally(() => {
		if (foregroundRefresh?.work === work) foregroundRefresh = undefined;
	});
	foregroundRefresh = { userId, work };
	return work;
}

/** The map needs acknowledgement for its own conversation, beyond a local GPS fix. */
export function publishLiveLocationFix(
	userId: string,
	chatId: string,
	fix: LocationSample,
) {
	return serialize(() => publishForeground(userId, fix, chatId));
}

/** Rebind an existing share only when the owner asks to resume on this phone. */
export async function resumeLiveLocation(userId: string, chatId: string) {
	const permission = await ensureForegroundLocation();
	if (!permission.granted)
		throw new Error("Allow location access to resume sharing on this phone.");
	const fix = await getAccurateCurrentPosition({
		timeoutMs: 5_000,
		target: 30,
	});
	await serialize(async () => {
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
		const resumed = await locationRequest((signal) =>
			apiClient.location.resume.mutate(
				{ chatId, uploadKey, ...foregroundPayload(fix) },
				{ signal },
			),
		);
		if (!resumed)
			throw new Error(
				"This live share has ended. Start sharing again if you want to.",
			);
		await restoreBackgroundTracking();
	});
	return fix;
}

export async function ensureForegroundLocation(firstUseOnly = false) {
	const permission = await Location.getForegroundPermissionsAsync();
	return permission.granted ||
		!permission.canAskAgain ||
		(firstUseOnly &&
			permission.status !== Location.PermissionStatus.UNDETERMINED)
		? permission
		: Location.requestForegroundPermissionsAsync();
}

export async function ensureBackgroundLocation() {
	const permission = await Location.getBackgroundPermissionsAsync();
	return permission.granted || !permission.canAskAgain
		? permission
		: Location.requestBackgroundPermissionsAsync();
}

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
	onProgress?: (fix: LocationSample) => void,
) {
	return serialize(async () => {
		if (isRunningInExpoGo() || !(await TaskManager.isAvailableAsync()))
			throw new Error("Background location requires a native Wave build.");
		const foreground = await ensureForegroundLocation();
		if (!foreground.granted)
			throw new Error(
				"Allow location access in device settings to share your location.",
			);
		if (!hasPreciseLocationPermission(foreground))
			throw new Error(
				Platform.OS === "ios"
					? "Turn on Precise Location for Wave in Settings › Privacy › Location Services so your exact position can be shared."
					: "Choose “Precise” for Wave’s location permission in device settings so your exact position can be shared.",
			);
		if (!(await ensureBackgroundLocation()).granted)
			throw new Error(
				"Allow background location in device settings to share your location.",
			);
		const fix = await getAccurateCurrentPosition({
			onProgress,
			allowSettingsPrompt: true,
		});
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
				...fix,
			});
		} catch (error) {
			await reconcile(userId).catch(() => {});
			throw error;
		}
	});
}

export async function stopSharingLocation(userId: string, chatId: string) {
	// Revocation must not wait for a slow GPS fix.
	await apiClient.location.stop.mutate({ chatId });
	await serialize(() => reconcile(userId));
}
