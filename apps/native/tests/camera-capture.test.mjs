import assert from "node:assert/strict";
import test from "node:test";
import {
	cameraZoom,
	clipZoom,
	fittedPhoto,
	scaleSticker,
	trimAt,
	videoDurationLabel,
} from "../lib/camera-capture.ts";

test("camera duration formats milliseconds as minutes and seconds", () => {
	assert.equal(videoDurationLabel(4900), "0:04");
	assert.equal(videoDurationLabel(3000), "0:03");
	assert.equal(videoDurationLabel(65_000), "1:05");
	assert.equal(videoDurationLabel(120_975), "2:00");
	assert.equal(videoDurationLabel(undefined), undefined);
});

test("camera zoom clamps to the native range and rounds fine gesture updates", () => {
	assert.equal(cameraZoom(-0.2), 0);
	assert.equal(cameraZoom(1.5), 1);
	assert.equal(cameraZoom(0.1241), 0.124);
});

test("photo stickers use the fitted image bounds inside the preview", () => {
	const bounds = { width: 300, height: 450 };
	assert.deepEqual(fittedPhoto(bounds, { width: 100, height: 200 }), {
		width: 225,
		height: 450,
	});
	assert.deepEqual(fittedPhoto(bounds, { width: 200, height: 100 }), {
		width: 300,
		height: 150,
	});
});

test("trims retain at least half a second and never cross either boundary", () => {
	const full = { startMs: 0, endMs: 0 };
	const trimmed = trimAt(full, "start", 2345.8, 8000);
	assert.deepEqual(trimmed, { startMs: 2346, endMs: 8000 });
	assert.deepEqual(trimAt(trimmed, "end", 0, 8000), {
		startMs: 2346,
		endMs: 2846,
	});
	assert.deepEqual(trimAt(trimmed, "start", 9000, 8000), {
		startMs: 7500,
		endMs: 8000,
	});
	assert.deepEqual(trimAt(full, "start", 100, 350), { startMs: 0, endMs: 350 });
	assert.deepEqual(trimAt(full, "end", 8500, 8000), {
		startMs: 0,
		endMs: 8000,
	});
});

test("resizing a saved sticker preserves its source and keeps it on the image", () => {
	const sticker = {
		id: 1,
		x: 0.02,
		y: 0.99,
		emoji: "",
		imageUri: "/api/chat/stickers/example.webp",
		size: 0.2,
	};
	const frame = { width: 300, height: 600 };
	assert.deepEqual(scaleSticker(sticker, 2, frame), {
		...sticker,
		x: 0.4,
		y: 0.8,
		size: 0.8,
	});
	assert.equal(scaleSticker(sticker, 0, frame).size, 0.08);
});

test("video pinch zoom compounds and returns to the full frame without exposing borders", () => {
	assert.equal(clipZoom(1, 1.35), 1.35);
	assert.equal(clipZoom(2, 1.5), 3);
	assert.equal(clipZoom(3, 3), 4);
	assert.equal(clipZoom(2, 0.3), 1);
});
test("trim handles can move both ways without losing the opposite edge", () => {
	const range = { startMs: 2000, endMs: 5200 };
	const longer = trimAt(range, "start", 500, 7000);
	assert.deepEqual(longer, { startMs: 500, endMs: 5200 });
	assert.deepEqual(trimAt(longer, "end", 6500, 7000), {
		startMs: 500,
		endMs: 6500,
	});
	assert.deepEqual(trimAt(longer, "end", 200, 7000), {
		startMs: 500,
		endMs: 1000,
	});
});
