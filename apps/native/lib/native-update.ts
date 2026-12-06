import { create } from "@wave/state";
import { requireOptionalNativeModule } from "expo";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";
import { z } from "zod";
import { isNewerVersionCode } from "./native-update-version";
import { logError, logInfo, logWarn } from "./logger";
import { storage } from "./storage";

const repo = "Aayush0966/wave";
const releaseUrl = `https://api.github.com/repos/${repo}/releases/tags/latest`;
const assetBase = `https://github.com/${repo}/releases/download/latest/`;
const promptKey = "wave:native-update:last-offered";
const apkName = "wave-production.apk";

const releaseSchema = z.object({
	assets: z.array(
		z.object({ name: z.string(), browser_download_url: z.string() }),
	),
});
const updateSchema = z.object({
	version: z.string().trim().min(1).max(40),
	versionCode: z.number().int().positive(),
	apkUrl: z.string(),
	publishedAt: z.iso.datetime(),
});

export type NativeUpdate = z.infer<typeof updateSchema>;
export const useNativeUpdate = create<{ offer: NativeUpdate | null }>()(() => ({
	offer: null,
}));

let checking = false;
let lastOffered = 0;
let cleanedCache = false;

const cacheFile = () => new File(Paths.cache, apkName);

function removeCachedApk(file: File) {
	try {
		if (file.exists) file.delete();
	} catch {
		// Android also evicts files in this directory when it needs space.
	}
}

async function fetchNativeUpdate() {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 10_000);
	try {
		const releaseResponse = await fetch(releaseUrl, {
			headers: { Accept: "application/vnd.github+json" },
			signal: controller.signal,
		});
		if (!releaseResponse.ok) return;
		const { assets } = releaseSchema.parse(await releaseResponse.json());
		const assetUrl = (name: string) => {
			const url = assets.find(
				(asset) => asset.name === name,
			)?.browser_download_url;
			return url?.toLowerCase() === (assetBase + name).toLowerCase()
				? url
				: undefined;
		};
		const manifestUrl = assetUrl("latest.json");
		const apkUrl = assetUrl(apkName);
		if (!manifestUrl || !apkUrl) return;

		const manifestResponse = await fetch(manifestUrl, {
			signal: controller.signal,
		});
		if (!manifestResponse.ok) return;
		const update = updateSchema.parse(await manifestResponse.json());
		if (update.apkUrl.toLowerCase() === apkUrl.toLowerCase())
			return { ...update, apkUrl };
	} finally {
		clearTimeout(timeout);
	}
}

export async function checkForNativeUpdate(options?: {
	manual?: boolean;
}) {
	if (Platform.OS !== "android" || checking || useNativeUpdate.getState().offer)
		return;
	checking = true;
	try {
		const { channel } = await import("expo-updates");
		if (channel !== "production") {
			logInfo(
				"updates",
				"Native update check skipped — not the production channel",
			);
			return;
		}
		if (!cleanedCache) {
			removeCachedApk(cacheFile());
			cleanedCache = true;
		}
		const { nativeBuildVersion } = await import("expo-application");
		const update = await fetchNativeUpdate();
		if (!update) {
			logInfo("updates", "Native update check: no release found");
			return;
		}
		if (!isNewerVersionCode(update.versionCode, nativeBuildVersion)) {
			logInfo(
				"updates",
				`Native update check: already on the newest build (code ${update.versionCode})`,
			);
			return;
		}
		const remembered = Number(await storage.get(promptKey)) || 0;
		// A manual check (Settings → Check for updates) re-offers a build
		// dismissed earlier instead of staying silent about it.
		if (
			!options?.manual &&
			update.versionCode <= Math.max(lastOffered, remembered)
		) {
			logInfo(
				"updates",
				`Native update v${update.version} already offered — not showing again`,
			);
			return;
		}

		// Record the offer before showing it so Later, Back, and relaunch all work the same way.
		lastOffered = update.versionCode;
		await storage.set(promptKey, String(update.versionCode));
		useNativeUpdate.setState({ offer: update });
		logInfo(
			"updates",
			`Native update available: v${update.version} (code ${update.versionCode})`,
		);
	} catch (error) {
		logWarn(
			"updates",
			"Native update check failed",
			error instanceof Error ? error.message : String(error),
		);
	} finally {
		checking = false;
	}
}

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
	logInfo("updates", `Downloading native update v${update.version}…`);
	const { startActivityAsync } = await import("expo-intent-launcher");
	try {
		removeCachedApk(file);
		try {
			const task = File.createDownloadTask(update.apkUrl, file, {
				onProgress: ({ bytesWritten, totalBytes }) =>
					onProgress(
						totalBytes > 0
							? Math.min(100, Math.round((bytesWritten / totalBytes) * 100))
							: null,
					),
			});
			const downloaded = await task.downloadAsync();
			if (!downloaded?.size) throw new Error("Empty APK");
		} catch (error) {
			logError(
				"updates",
				"Native APK download failed",
				error instanceof Error ? error.message : String(error),
			);
			throw new Error(
				"The APK download failed. Check your connection and available storage, then try again.",
			);
		}
		onInstalling();
		logInfo("updates", "Opening the installer for the native update");
		const data = await getContentUriAsync(file.uri);
		// Keep Android's own failure dialog for installer errors, including signing conflicts.
		await startActivityAsync("android.intent.action.VIEW", {
			data,
			type: "application/vnd.android.package-archive",
			flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
		});
	} finally {
		removeCachedApk(file);
	}
}
