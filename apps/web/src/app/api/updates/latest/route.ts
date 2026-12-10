import { prisma } from "@wave/db";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Latest production APK manifest, served from Wave’s own server.
 *
 * GET /api/updates/latest returns the manifest the native app checks
 * instead of the GitHub API (whose unauthenticated lookup is rate-limited
 * to 60 requests/hour per shared IP and fails on mobile networks).
 * The APK itself comes from Cloudflare R2 (dl.lowkeybuilds.dev); only the
 * manifest moved here.
 *
 * POST /api/updates/latest publishes a new manifest. It is called by CI
 * after an EAS build and requires the shared secret in the
 * `x-update-publish-secret` header, matching the UPDATE_PUBLISH_SECRET
 * server env var. Returns 503 while that env var is unset.
 */
// The APK is hosted on Cloudflare R2. The GitHub Releases URL is still
// accepted so older manifests keep publishing.
const APK_URL_PREFIXES = [
	"https://dl.lowkeybuilds.dev/",
	"https://github.com/Aayush0966/wave/releases/download/latest/",
];

const manifestSchema = z.object({
	version: z.string().trim().min(1).max(40),
	versionCode: z.number().int().positive(),
	apkUrl: z.string(),
	publishedAt: z.iso.datetime(),
	apkSize: z.number().int().positive().optional(),
});

function isValidApkUrl(url: string): boolean {
	return (
		APK_URL_PREFIXES.some((prefix) => url.startsWith(prefix)) &&
		url.endsWith("/wave-production.apk")
	);
}

export async function GET() {
	const manifest = await prisma.updateManifest.findUnique({
		where: { id: "latest" },
	});
	if (!manifest) {
		return Response.json(
			{ error: "No update manifest published yet." },
			{ status: 404 },
		);
	}
	return Response.json({
		version: manifest.version,
		versionCode: manifest.versionCode,
		apkUrl: manifest.apkUrl,
		...(manifest.apkSize !== null ? { apkSize: manifest.apkSize } : {}),
		publishedAt: manifest.publishedAt.toISOString(),
	});
}

export async function POST(request: Request) {
	const secret = process.env.UPDATE_PUBLISH_SECRET;
	if (!secret) {
		return Response.json(
			{ error: "Update publishing is not configured." },
			{ status: 503 },
		);
	}
	const provided = request.headers.get("x-update-publish-secret") ?? "";
	const providedBuffer = Buffer.from(provided);
	const secretBuffer = Buffer.from(secret);
	if (
		providedBuffer.length !== secretBuffer.length ||
		!timingSafeEqual(providedBuffer, secretBuffer)
	) {
		return Response.json({ error: "Unauthorized." }, { status: 401 });
	}
	let payload: unknown;
	try {
		payload = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON." }, { status: 400 });
	}
	const parsed = manifestSchema.safeParse(payload);
	if (!parsed.success || !isValidApkUrl(parsed.data.apkUrl)) {
		return Response.json({ error: "Invalid manifest." }, { status: 400 });
	}
	const data = parsed.data;
	await prisma.updateManifest.upsert({
		where: { id: "latest" },
		create: {
			id: "latest",
			version: data.version,
			versionCode: data.versionCode,
			apkUrl: data.apkUrl,
			apkSize: data.apkSize ?? null,
			publishedAt: new Date(data.publishedAt),
		},
		update: {
			version: data.version,
			versionCode: data.versionCode,
			apkUrl: data.apkUrl,
			apkSize: data.apkSize ?? null,
			publishedAt: new Date(data.publishedAt),
		},
	});
	return Response.json({ ok: true });
}
