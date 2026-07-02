import { voiceTime } from "@wave/db/schemas/voice";

export type PhotoSticker = {
	id: number;
	emoji: string;
	x: number;
	y: number;
	size: number;
};

export function videoDurationLabel(durationMs: number | undefined) {
	return durationMs && Number.isFinite(durationMs) && durationMs > 0
		? voiceTime(durationMs / 1000)
		: undefined;
}

export function cameraZoom(value: number) {
	return Number.isNaN(value)
		? 0
		: Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

export function fittedPhoto(
	bounds: { width: number; height: number },
	photo: { width: number; height: number },
) {
	if (photo.width <= 0 || photo.height <= 0) return bounds;
	const scale = Math.min(
		bounds.width / photo.width,
		bounds.height / photo.height,
	);
	return { width: photo.width * scale, height: photo.height * scale };
}
