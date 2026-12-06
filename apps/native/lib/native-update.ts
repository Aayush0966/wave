import { create } from "@wave/state";
import { requireOptionalNativeModule } from "expo";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";
import { logError, logInfo, logWarn } from "./logger";
import {
	apkName,
	fetchNativeUpdate,
	type NativeUpdate,
} from "./native-update-release";
import { isNewerVersionCode } from "./native-update-version";
import { storage } from "./storage";
import type { UpdateCheck } from "./update-status";

const promptKey = "wave:native-update:last-offered";

export const useNativeUpdate = create<{ offer: NativeUpdate | null }>()(() => ({
	offer: null,
}));

let checking: Promise<NativeUpdate | "unsupported" | "current"> | undefined;
let lastOffered = 0;
let clearedOldDownload = false;

const cacheFile = () => new File(Paths.cache, apkName);

function removeCachedApk(file: File) {
	try {
		if (file.exists) file.delete();
	} catch {
		// Android also evicts files in this directory when it needs space.
	}
}

async function findNativeUpdate() {
	const { channel } = await import("expo-updates");
	if (channel !== "production") return "unsupported" as const;
	const { nativeBuildVersion } = await import("expo-application");
	if (
		!nativeBuildVersion ||
		!Number.isSafeInteger(Number(nativeBuildVersion)) ||
		!/^\d+$/.test(nativeBuildVersion) ||
		Number(nativeBuildVersion) < 1
	)
		throw new Error("Installed Android build number is unavailable");
	if (!clearedOldDownload) {
		removeCachedApk(cacheFile());
		clearedOldDownload = true;
	}
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 10_000);
	try {
		const update = await fetchNativeUpdate(fetch, controller.signal);
		return isNewerVersionCode(update.versionCode, nativeBuildVersion)
			? update
			: ("current" as const);
	} finally {
		clearTimeout(timeout);
	}
}

export async function checkForNativeUpdate(options?: {
	manual?: boolean;
}): Promise<UpdateCheck> {
	if (Platform.OS !== "android" || __DEV__) return { status: "unsupported" };
	if (useNativeUpdate.getState().offer) return { status: "available" };
	try {
		checking ??= findNativeUpdate().finally(() => {
			checking = undefined;
		});
		const update = await checking;
		if (typeof update === "string") return { status: update };
		const remembered = Number(await storage.get(promptKey)) || 0;
		if (
			!options?.manual &&
			update.versionCode <= Math.max(lastOffered, remembered)
		)
			return { status: "available" };
		lastOffered = update.versionCode;
		useNativeUpdate.setState({ offer: update });
		void storage.set(promptKey, String(update.versionCode));
		return { status: "available" };
	} catch (error) {
		logWarn(
			"updates",
			"Native update check failed",
			error instanceof Error ? error.message : String(error),
		);
		return {
			status: "failed",
			message: "Couldn’t check for an Android update. Try again in a moment.",
		};
	}
}

export class UpdateDownloadError extends Error {}

type InstallPermission = "allowed" | "denied" | "unavailable";

export async function getInstallPermission() {
	if (Platform.OS !== "android") return "unavailable";
	const module = requireOptionalNativeModule<{
		getInstallPermission(): Promise<InstallPermission>;
	}>("WaveNativeUpdate");
	return (await module?.getInstallPermission()) ?? "unavailable";
}

export async function openUnknownAppsSettings() {
	const { applicationId } = await import("expo-application");
	const { startActivityAsync } = await import("expo-intent-launcher");
	if (!applicationId) throw new Error("Wave could not open Android settings.");
	await startActivityAsync("android.settings.MANAGE_UNKNOWN_APP_SOURCES", {
		data: `package:${applicationId}`,
	});
}

export async function downloadAndInstallUpdate(
	update: NativeUpdate,
	onProgress: (percent: number | null) => void,
	onInstalling: () => void,
) {
	const file = cacheFile();
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 10 * 60_000);
	logInfo("updates", `Downloading native update v${update.version}…`);
	try {
		const { startActivityAsync } = await import("expo-intent-launcher");
		removeCachedApk(file);
		try {
			const task = File.createDownloadTask(update.apkUrl, file, {
				signal: controller.signal,
				onProgress: ({ bytesWritten, totalBytes }) =>
					onProgress(
						totalBytes > 0
							? Math.min(100, Math.round((bytesWritten / totalBytes) * 100))
							: null,
					),
			});
			const downloaded = await task.downloadAsync();
			if (
				!downloaded?.size ||
				(update.apkSize && downloaded.size !== update.apkSize)
			)
				throw new Error(
					"The APK is incomplete or no longer matches this release",
				);
		} catch (error) {
			logError(
				"updates",
				"Native APK download failed",
				error instanceof Error ? error.message : String(error),
			);
			throw new UpdateDownloadError(
				controller.signal.aborted
					? "The Android update download timed out. Try again on a stable connection."
					: "Couldn’t download the Android update. Check your connection and available storage, then try again.",
			);
		}
		clearTimeout(timeout);
		onInstalling();
		logInfo("updates", "Opening the installer for the native update");
		const data = await getContentUriAsync(file.uri);
		// Keep Android's own failure dialog for installer errors, including signing conflicts.
		return (
			(
				await startActivityAsync("android.intent.action.INSTALL_PACKAGE", {
					data,
					type: "application/vnd.android.package-archive",
					flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
					extra: { "android.intent.extra.RETURN_RESULT": true },
				})
			).resultCode === -1
		);
	} finally {
		clearTimeout(timeout);
		removeCachedApk(file);
	}
}
