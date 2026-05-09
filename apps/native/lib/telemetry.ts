import { create } from "@wave/state";
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { Platform } from "react-native";
import {
	logInfo,
	logWarn,
	readPendingErrorReport,
	clearPendingErrorReport,
	recordLogsSentAt,
	scrubEntries,
	useLogStore,
} from "./logger";
import { storage } from "./storage";

const PREFS_KEY = "wave:telemetry:v1";
/** At most one automatic error report per hour, so a crash loop can’t spam the server. */
const AUTO_SEND_COOLDOWN_MS = 60 * 60 * 1000;
/** How many of the most recent log entries an automatic report carries. */
const AUTO_SEND_ENTRY_LIMIT = 100;
const REQUEST_TIMEOUT_MS = 10_000;

type TelemetryPrefs = {
	autoSendEnabled: boolean;
	lastAutoSendAt: number | null;
};

type TelemetryState = TelemetryPrefs & {
	/** False until the saved prefs have loaded; the toggle is disabled until then. */
	loaded: boolean;
	setAutoSendEnabled: (next: boolean) => Promise<void>;
};

export const useTelemetry = create<TelemetryState>()((set, get) => ({
	autoSendEnabled: true,
	lastAutoSendAt: null,
	loaded: false,
	setAutoSendEnabled: async (next) => {
		set({ autoSendEnabled: next });
		await savePrefs({
			autoSendEnabled: next,
			lastAutoSendAt: get().lastAutoSendAt,
		});
	},
}));

let prefsLoaded = false;

async function loadPrefs(): Promise<TelemetryPrefs> {
	const raw = await storage.get(PREFS_KEY);
	if (!raw) return { autoSendEnabled: true, lastAutoSendAt: null };
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") throw new Error("Bad prefs");
		const prefs = parsed as Partial<TelemetryPrefs>;
		return {
			autoSendEnabled:
				typeof prefs.autoSendEnabled === "boolean"
					? prefs.autoSendEnabled
					: true,
			lastAutoSendAt:
				typeof prefs.lastAutoSendAt === "number"
					? prefs.lastAutoSendAt
					: null,
		};
	} catch {
		return { autoSendEnabled: true, lastAutoSendAt: null };
	}
}

async function savePrefs(prefs: TelemetryPrefs): Promise<void> {
	await storage.set(PREFS_KEY, JSON.stringify(prefs));
}

/** Loads the saved telemetry prefs into the store. Safe to call more than once. */
export async function initTelemetry(): Promise<void> {
	if (prefsLoaded) return;
	prefsLoaded = true;
	const prefs = await loadPrefs();
	useTelemetry.setState({ ...prefs, loaded: true });
}

async function noteAutoSendAt(now: number): Promise<void> {
	useTelemetry.setState({ lastAutoSendAt: now });
	await savePrefs({
		autoSendEnabled: useTelemetry.getState().autoSendEnabled,
		lastAutoSendAt: now,
	});
}

type DeviceInfo = {
	appVersion: string | null;
	buildVersion: string | null;
	platform: string | null;
	runtimeVersion: string | null;
	updateId: string | null;
};

function getDeviceInfo(): DeviceInfo {
	return {
		appVersion: Constants.expoConfig?.version ?? null,
		buildVersion: Application.nativeBuildVersion ?? null,
		platform: Platform.OS,
		runtimeVersion: Updates.runtimeVersion
			? String(Updates.runtimeVersion)
			: null,
		updateId: Updates.updateId ?? null,
	};
}

/**
 * Reports the signed-in user’s current build to the server so the
 * dashboard can show who is on which version. Fire-and-forget: never
 * throws, and logs a warning instead.
 */
export async function sendHeartbeat(userId: string): Promise<boolean> {
	try {
		const { env } = await import("./env");
		const device = getDeviceInfo();
		const versionCode =
			device.buildVersion && /^\d+$/.test(device.buildVersion)
				? Number(device.buildVersion)
				: null;
		if (!device.appVersion || !versionCode || !device.platform) {
			logWarn("telemetry", "Heartbeat skipped: build info unavailable");
			return false;
		}
		const body: {
			userId: string;
			platform: string;
			appVersion: string;
			versionCode: number;
			runtimeVersion?: string;
			updateId?: string;
		} = {
			userId,
			platform: device.platform,
			appVersion: device.appVersion,
			versionCode,
		};
		if (device.runtimeVersion) body.runtimeVersion = device.runtimeVersion;
		if (device.updateId) body.updateId = device.updateId;
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
		try {
			const response = await fetch(`${env.serverUrl}/api/client-version`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
				signal: controller.signal,
			});
			if (!response.ok) {
				logWarn(
					"telemetry",
					"Heartbeat rejected",
					`Server answered ${response.status}.`,
				);
				return false;
			}
			return true;
		} finally {
			clearTimeout(timeout);
		}
	} catch (error) {
		logWarn(
			"telemetry",
			"Heartbeat failed",
			error instanceof Error ? error.message : String(error),
		);
		return false;
	}
}

/**
 * Sends a queued automatic error report (most recent log entries) to the
 * server, if automatic sending is on and the hourly cooldown has passed.
 * A failed send stays queued for the next idle window. Never throws.
 */
export async function sendPendingErrorReport(
	userId: string | null,
): Promise<boolean> {
	try {
		await initTelemetry();
		const state = useTelemetry.getState();
		if (!state.autoSendEnabled) return false;
		const pending = await readPendingErrorReport();
		if (!pending) return false;
		if (
			state.lastAutoSendAt !== null &&
			Date.now() - state.lastAutoSendAt < AUTO_SEND_COOLDOWN_MS
		) {
			return false;
		}
		const entries = scrubEntries(
			useLogStore.getState().entries.slice(-AUTO_SEND_ENTRY_LIMIT),
		);
		if (entries.length === 0) {
			await clearPendingErrorReport();
			return false;
		}
		const { env } = await import("./env");
		const device = getDeviceInfo();
		const versionCode =
			device.buildVersion && /^\d+$/.test(device.buildVersion)
				? Number(device.buildVersion)
				: null;
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
		try {
			const response = await fetch(`${env.serverUrl}/api/error-reports`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					...(userId ? { userId } : {}),
					summary: pending.summary,
					device: {
						appVersion: device.appVersion,
						buildVersion: device.buildVersion,
						platform: device.platform,
					},
					...(device.appVersion ? { appVersion: device.appVersion } : {}),
					...(versionCode ? { versionCode } : {}),
					...(device.platform ? { platform: device.platform } : {}),
					sentAt: new Date().toISOString(),
					entries,
				}),
				signal: controller.signal,
			});
			if (!response.ok) {
				logWarn(
					"telemetry",
					"Automatic error report rejected",
					`Server answered ${response.status}.`,
				);
				return false;
			}
		} finally {
			clearTimeout(timeout);
		}
		await clearPendingErrorReport();
		await noteAutoSendAt(Date.now());
		await recordLogsSentAt();
		logInfo("telemetry", "Automatic error report sent");
		return true;
	} catch (error) {
		logWarn(
			"telemetry",
			"Automatic error report failed",
			error instanceof Error ? error.message : String(error),
		);
		return false;
	}
}
