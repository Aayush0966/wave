export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
export const MEDIA_ACCEPT =
	"image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm";

export const MEDIA_TYPES = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/gif": "gif",
	"image/webp": "webp",
	"video/mp4": "mp4",
	"video/webm": "webm",
} as const;

export type MediaType = keyof typeof MEDIA_TYPES;

export function validateMedia(file: { type: string; size: number }) {
	if (!(file.type in MEDIA_TYPES))
		return "Choose a JPEG, PNG, GIF, WebP, MP4, or WebM file.";
	if (file.size === 0) return "The selected file is empty.";
	if (file.size > MAX_MEDIA_BYTES) return "Files must be 25 MB or smaller.";
	return null;
}
