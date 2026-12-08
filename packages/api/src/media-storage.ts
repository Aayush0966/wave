import { unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";

export const mediaDirectory = () => {
	const configured = process.env.MEDIA_STORAGE_DIR;
	if (process.env.NODE_ENV === "production" && !configured)
		throw new Error(
			"MEDIA_STORAGE_DIR must point to a persistent volume in production",
		);
	if (configured && !path.isAbsolute(configured))
		throw new Error("MEDIA_STORAGE_DIR must be an absolute path");
	return configured || path.join(process.cwd(), ".chat-media");
};
export const validMediaFilename = (filename: string) =>
	/^[0-9a-f-]{36}\.(jpg|png|gif|webp|mp4|webm|mov|m4a|wav)$/.test(filename);

// --- Cloudinary backend -------------------------------------------------
// Uploads are stored as authenticated (private) assets under
// wave/chat-media/<uuid>.<ext>. The /api/chat/media/<filename> URL stays the
// canonical address: the GET route still enforces the participant check and
// proxies the bytes from Cloudinary, so media is never publicly reachable.
// Without CLOUDINARY_* credentials everything falls back to local disk, which
// is what local dev uses.

const cloudinaryFolders = {
	chat: "wave/chat-media",
	avatar: "wave/avatars",
	sticker: "wave/stickers",
};
type MediaKind = keyof typeof cloudinaryFolders;

export const isCloudinaryConfigured = () =>
	Boolean(
		process.env.CLOUDINARY_CLOUD_NAME &&
			process.env.CLOUDINARY_API_KEY &&
			process.env.CLOUDINARY_API_SECRET,
	);

let cloudinaryReady = false;
const configureCloudinary = () => {
	if (cloudinaryReady) return;
	cloudinary.config({
		cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
		api_key: process.env.CLOUDINARY_API_KEY,
		api_secret: process.env.CLOUDINARY_API_SECRET,
		secure: true,
	});
	cloudinaryReady = true;
};

/** Production needs Cloudinary, or MEDIA_STORAGE_DIR on a persistent volume. */
export const requireMediaBackendInProduction = () => {
	if (
		process.env.NODE_ENV === "production" &&
		!isCloudinaryConfigured() &&
		!process.env.MEDIA_STORAGE_DIR
	)
		throw new Error(
			"Media storage needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET, or MEDIA_STORAGE_DIR pointing at a persistent volume",
		);
};

export const cloudinaryPublicId = (
	filename: string,
	kind: MediaKind = "chat",
) =>
	`${cloudinaryFolders[kind]}/${filename.slice(0, filename.lastIndexOf("."))}`;

export const cloudinaryResourceType = (filename: string): "image" | "video" =>
	/\.(mp4|webm|mov|m4a|wav)$/.test(filename) ? "video" : "image";

const cloudinaryFormat = (filename: string) =>
	filename.slice(filename.lastIndexOf(".") + 1);

export async function uploadMediaToCloudinary(
	bytes: Buffer,
	filename: string,
	kind: MediaKind = "chat",
) {
	configureCloudinary();
	await new Promise<void>((resolve, reject) => {
		const stream = cloudinary.uploader.upload_stream(
			{
				resource_type: "auto",
				type: "authenticated",
				public_id: cloudinaryPublicId(filename, kind),
				format: cloudinaryFormat(filename),
				overwrite: false,
			},
			(error) => {
				if (error) reject(error);
				else resolve();
			},
		);
		Readable.from(bytes).on("error", reject).pipe(stream);
	});
}

export async function fetchMediaFromCloudinary(
	filename: string,
	range?: string | null,
	kind: MediaKind = "chat",
) {
	configureCloudinary();
	const url = cloudinary.url(cloudinaryPublicId(filename, kind), {
		resource_type: cloudinaryResourceType(filename),
		type: "authenticated",
		format: cloudinaryFormat(filename),
		sign_url: true,
		secure: true,
	});
	return await fetch(url, range ? { headers: { Range: range } } : undefined);
}

export async function deleteMediaFromCloudinary(
	filename: string,
	kind: MediaKind = "chat",
) {
	configureCloudinary();
	await cloudinary.uploader
		.destroy(cloudinaryPublicId(filename, kind), {
			resource_type: cloudinaryResourceType(filename),
			type: "authenticated",
			invalidate: true,
		})
		.catch((error: unknown) => {
			console.error("Cloudinary media delete failed", error);
		});
}

export async function listCloudinaryMedia() {
	configureCloudinary();
	const folder = cloudinaryFolders.chat;
	const result = await cloudinary.search
		.expression(`folder:${folder}`)
		.sort_by("created_at", "desc")
		.max_results(500)
		.execute();
	const resources = (
		result as unknown as {
			resources: Array<{
				public_id: string;
				format: string;
				resource_type: string;
				type: string;
				created_at: string;
				bytes: number;
			}>;
		}
	).resources;
	return resources
		.filter((resource) => resource.type === "authenticated")
		.map((resource) => ({
			filename: `${resource.public_id.slice(folder.length + 1)}.${resource.format}`,
			createdAt: resource.created_at,
			bytes: resource.bytes,
		}));
}

export async function removeMedia(attachmentUrls: string[]) {
	await Promise.all(
		attachmentUrls.map(async (url) => {
			const filename = url.startsWith("/api/chat/media/")
				? url.slice("/api/chat/media/".length)
				: "";
			if (!validMediaFilename(filename)) return;
			if (isCloudinaryConfigured()) {
				await deleteMediaFromCloudinary(filename);
				return;
			}
			await unlink(
				path.join(/* turbopackIgnore: true */ mediaDirectory(), filename),
			).catch((error: NodeJS.ErrnoException) => {
				if (error.code !== "ENOENT")
					console.error("Media cleanup failed; orphan sweep will retry", error);
			});
		}),
	);
}

export function signCloudinaryVideo(filename: string, timestamp: number) {
	if (!isCloudinaryConfigured())
		throw new Error("Private Cloudinary storage is unavailable");
	configureCloudinary();
	const fields = {
		public_id: cloudinaryPublicId(filename),
		type: "authenticated",
		overwrite: "false",
		timestamp: String(timestamp),
	};
	const config = cloudinary.config();
	return {
		url: `https://api.cloudinary.com/v1_1/${config.cloud_name}/video/upload`,
		fields: {
			...fields,
			api_key: config.api_key ?? "",
			signature: cloudinary.utils.api_sign_request(
				fields,
				config.api_secret ?? "",
			),
		},
	};
}

export async function headCloudinaryVideo(filename: string) {
	if (!isCloudinaryConfigured())
		throw new Error("Private Cloudinary storage is unavailable");
	configureCloudinary();
	try {
		return (await cloudinary.api.resource(cloudinaryPublicId(filename), {
			resource_type: "video",
			type: "authenticated",
		})) as { bytes: number; format: string };
	} catch (error) {
		if (
			(error as { error?: { http_code?: number }; http_code?: number })
				.http_code === 404 ||
			(error as { error?: { http_code?: number } }).error?.http_code === 404
		)
			return null;
		throw error;
	}
}

export async function removeDirectCloudinaryVideo(filename: string) {
	if (!isCloudinaryConfigured())
		throw new Error("Private Cloudinary storage is unavailable");
	configureCloudinary();
	await cloudinary.uploader.destroy(cloudinaryPublicId(filename), {
		resource_type: "video",
		type: "authenticated",
		invalidate: true,
	});
}
