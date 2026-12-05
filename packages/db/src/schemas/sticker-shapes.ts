import type { StickerShape } from "./together.schemas";

/** Sticker outlines drawn on a 512 × 512 canvas, shared by the server renderer and the app's live preview. */
export const STICKER_CANVAS = 512;
export const STICKER_SHAPE_PATHS: Record<StickerShape, string> = {
	circle: "M256 30 A226 226 0 1 1 255.9 30 Z",
	heart:
		"M256 462 C116 368 34 286 34 178 C34 104 90 50 160 50 C204 50 238 72 256 108 C274 72 308 50 352 50 C422 50 478 104 478 178 C478 286 396 368 256 462 Z",
	star: "M256.0 36.0 L317.1 177.9 L470.9 192.2 L354.9 294.1 L388.8 444.8 L256.0 366.0 L123.2 444.8 L157.1 294.1 L41.1 192.2 L194.9 177.9 Z",
	squircle:
		"M176 34 H336 C426 34 478 86 478 176 V336 C478 426 426 478 336 478 H176 C86 478 34 426 34 336 V176 C34 86 86 34 176 34 Z",
	full: "M86 34 H426 C454 34 478 58 478 86 V426 C478 454 454 478 426 478 H86 C58 478 34 454 34 426 V86 C34 58 58 34 86 34 Z",
};
