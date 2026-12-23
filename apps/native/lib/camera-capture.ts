import { voiceTime } from "@wave/db/schemas/voice";

export type PhotoSticker = {
	id: number;
	emoji: string;
	imageUri?: string;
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
		: Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
}

export function clipZoom(initial: number, pinch: number) {
	"worklet";
	return Math.max(1, Math.min(4, initial * pinch));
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

export type ClipRange = { startMs: number; endMs: number };

export function trimAt(
	range: ClipRange,
	edge: "start" | "end",
	positionMs: number,
	durationMs: number,
): ClipRange {
	"worklet";
	const endMs = Math.min(range.endMs || durationMs, durationMs);
	const min = Math.min(durationMs, 500);
	const position = Math.round(positionMs);
	return edge === "start"
		? { startMs: Math.min(endMs - min, Math.max(0, position)), endMs }
		: {
				startMs: range.startMs,
				endMs: Math.min(durationMs, Math.max(range.startMs + min, position)),
			};
}

export function scaleSticker(
	sticker: PhotoSticker,
	size: number,
	frame: { width: number; height: number },
) {
	"worklet";
	const next = Math.max(0.08, Math.min(0.8, size));
	const radius = (next * Math.min(frame.width, frame.height)) / 2;
	const clamp = (v: number, extent: number) => {
		const inset = radius / Math.max(1, extent);
		return Math.min(1 - inset, Math.max(inset, v));
	};
	return {
		...sticker,
		size: next,
		x: clamp(sticker.x, frame.width),
		y: clamp(sticker.y, frame.height),
	};
}
