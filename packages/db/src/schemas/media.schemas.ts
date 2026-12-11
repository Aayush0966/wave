export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
// Keeps a multipart request below the hosted function's 4.5 MB body limit.
export const VIDEO_UPLOAD_PART_BYTES = 4 * 1024 * 1024;

export function videoUploadPart(total: number, index: number) {
	if (
		!Number.isSafeInteger(total) ||
		total <= VIDEO_UPLOAD_PART_BYTES ||
		total > MAX_MEDIA_BYTES ||
		!Number.isSafeInteger(index) ||
		index < 0
	)
		return null;
	const offset = VIDEO_UPLOAD_PART_BYTES * index;
	if (offset >= total) return null;
	const size = Math.min(VIDEO_UPLOAD_PART_BYTES, total - offset);
	return { offset, size, last: offset + size === total };
}

export const MEDIA_ACCEPT =
	"image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime";

export const MEDIA_TYPES = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/gif": "gif",
	"image/webp": "webp",
	"video/mp4": "mp4",
	"video/webm": "webm",
	"video/quicktime": "mov",
	"audio/mp4": "m4a",
	"audio/wav": "wav",
} as const;

export type MediaType = keyof typeof MEDIA_TYPES;

export function mediaLabel(messageType?: string) {
	switch (messageType) {
		case "IMAGE":
			return "Photo";
		case "VIDEO":
			return "Video";
		case "AUDIO":
			return "Voice message";
		case "STICKER":
			return "Sticker";
		case "LOCATION":
			return "Location";
		case "DRAWING":
			return "Guess the Drawing";
		default:
			return "";
	}
}

export function validateMedia(file: { type: string; size: number }) {
	if (!Object.hasOwn(MEDIA_TYPES, file.type))
		return "Choose a JPEG, PNG, GIF, WebP, MP4, WebM, MOV, M4A, or WAV file.";
	if (file.size === 0) return "The selected file is empty.";
	if (file.size > MAX_MEDIA_BYTES) return "Files must be 25 MB or smaller.";
	return null;
}
