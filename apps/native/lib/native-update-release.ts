import { z } from "zod";

const repo = "Aayush0966/wave";
export const apkName = "wave-production.apk";
const releaseUrl = `https://api.github.com/repos/${repo}/releases/tags/latest`;
const assetBase = `https://github.com/${repo}/releases/download/latest/`;

const releaseSchema = z.object({
	assets: z.array(
		z.object({
			name: z.string(),
			browser_download_url: z.string(),
			size: z.number().int().nonnegative().optional(),
		}),
	),
});
const updateSchema = z.object({
	version: z.string().trim().min(1).max(40),
	versionCode: z.number().int().positive(),
	apkUrl: z.string(),
	publishedAt: z.iso.datetime(),
	apkSize: z.number().int().positive().optional(),
});
export type NativeUpdate = z.infer<typeof updateSchema>;

export async function fetchNativeUpdate(
	request: typeof fetch,
	signal: AbortSignal,
) {
	const release = await request(releaseUrl, {
		headers: { Accept: "application/vnd.github+json" },
		signal,
		cache: "no-store",
	});
	if (!release.ok)
		throw new Error(`Release lookup returned HTTP ${release.status}`);
	const { assets } = releaseSchema.parse(await release.json());
	const asset = (name: string) =>
		assets.find(
			(item) =>
				item.name === name &&
				item.browser_download_url === assetBase + name &&
				item.size !== 0,
		);
	const manifest = asset("latest.json");
	const apk = asset(apkName);
	if (!manifest || !apk)
		throw new Error("Release is missing the manifest or APK");
	const response = await request(manifest.browser_download_url, {
		signal,
		cache: "no-store",
	});
	if (!response.ok)
		throw new Error(`Manifest lookup returned HTTP ${response.status}`);
	const update = updateSchema.parse(await response.json());
	if (
		update.apkUrl !== apk.browser_download_url ||
		(update.apkSize && apk.size && update.apkSize !== apk.size)
	)
		throw new Error("Release manifest does not match the APK");
	return { ...update, apkSize: update.apkSize ?? apk.size };
}
