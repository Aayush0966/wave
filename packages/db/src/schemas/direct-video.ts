import { MAX_MEDIA_BYTES } from "./media.schemas";

export const CLOUDINARY_VIDEO_BYTES = 100_000_000;
export const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
export const DIRECT_VIDEO_PART_BYTES = 8 * 1024 * 1024;
export const VIDEO_TYPES = [
	"video/mp4",
	"video/quicktime",
	"video/webm",
] as const;

export function videoUploadStorage(size: number) {
	if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_VIDEO_BYTES)
		return null;
	if (size <= MAX_MEDIA_BYTES) return "legacy";
	return size <= CLOUDINARY_VIDEO_BYTES ? "cloudinary" : "b2";
}

export function directVideoPart(total: number, partNumber: number) {
	if (
		videoUploadStorage(total) !== "b2" ||
		!Number.isInteger(partNumber) ||
		partNumber < 1
	)
		return null;
	const offset = (partNumber - 1) * DIRECT_VIDEO_PART_BYTES;
	if (offset >= total) return null;
	return { offset, size: Math.min(DIRECT_VIDEO_PART_BYTES, total - offset) };
}

export const isB2Media = (url: string) => url.startsWith("/api/chat/media/b2-");

export type DirectVideoPlan =
	| { status: "saved"; message: unknown }
	| { status: "uploaded"; uploadId: string }
	| {
			status: "upload";
			uploadId: string;
			storage: "cloudinary";
			url: string;
			fields: Record<string, string>;
	  }
	| {
			status: "upload";
			uploadId: string;
			storage: "b2";
			parts: { number: number; url: string }[];
	  };
