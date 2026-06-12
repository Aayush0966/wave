import { z } from "zod";

const repo = "Aayush0966/wave";
export const apkName = "wave-production.apk";
const assetBase = `https://github.com/${repo}/releases/download/latest/`;

const updateSchema = z.object({
	version: z.string().trim().min(1).max(40),
	versionCode: z.number().int().positive(),
	apkUrl: z.string(),
	publishedAt: z.iso.datetime(),
	apkSize: z.number().int().positive().optional(),
});
export type NativeUpdate = z.infer<typeof updateSchema>;

/**
 * Fetches the latest native build from the Wave server instead of the
 * GitHub API: the unauthenticated GitHub release lookup shares a 60
 * requests/hour limit per IP, which is what failed for users on shared
 * networks. The APK file itself still lives on GitHub releases — only
 * the manifest moved to our server (see /api/updates/latest).
 */
export async function fetchNativeUpdate(
	request: typeof fetch,
	signal: AbortSignal,
) {
	// Imported lazily so a missing EXPO_PUBLIC_SERVER_URL is reported by
	// this check instead of throwing when the module loads.
	const { env } = await import("./env");
	const response = await request(`${env.serverUrl}/api/updates/latest`, {
		headers: { Accept: "application/json" },
		signal,
		cache: "no-store",
	});
	if (!response.ok)
		throw new Error(`Manifest lookup returned HTTP ${response.status}`);
	const update = updateSchema.parse(await response.json());
	if (update.apkUrl !== assetBase + apkName || !update.apkSize)
		throw new Error("Update manifest does not match the APK");
	return { ...update, apkSize: update.apkSize };
}
