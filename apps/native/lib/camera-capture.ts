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

// A drag in tap-to-record mode adjusts zoom. Only a deliberate tap toggles capture.
export function shutterAction({
	tapVideo,
	recording,
	held,
	dragged,
	cancelled,
}: {
	tapVideo: boolean;
	recording: boolean;
	held: boolean;
	dragged: boolean;
	cancelled: boolean;
}) {
	if (!tapVideo && held) return "stop";
	if (cancelled || dragged) return "none";
	if (!tapVideo) return "photo";
	return recording ? "stop" : "start";
}

export function stickerTouchSize(size: number, width: number, height: number) {
	"worklet";
	return Math.max(44, 1.25 * size * Math.min(width, height));
}

// Hit test in the same fitted frame as the editor. The topmost sticker wins.
function stickerAt(
	stickers: PhotoSticker[],
	x: number,
	y: number,
	width: number,
	height: number,
) {
	"worklet";

	for (let index = stickers.length - 1; index >= 0; index--) {
		const item = stickers[index];
		if (!item) continue;
		const radius = stickerTouchSize(item.size, width, height) / 2;
		if (
			Math.abs(item.x * width - x) <= radius &&
			Math.abs(item.y * height - y) <= radius
		)
			return item;
	}
	return null;
}

export function pinchHit(
	stickers: PhotoSticker[],
	touches: readonly { absoluteX: number; absoluteY: number }[],
	box: { pageX: number; pageY: number; width: number; height: number },
) {
	"worklet";
	let inside = false;
	for (const finger of touches) {
		const x = finger.absoluteX - box.pageX;
		const y = finger.absoluteY - box.pageY;
		if (x < 0 || y < 0 || x > box.width || y > box.height) continue;
		inside = true;
		const item = stickerAt(stickers, x, y, box.width, box.height);
		if (item) return { item, inside };
	}
	return { item: null, inside };
}
