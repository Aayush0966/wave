import assert from "node:assert/strict";
import test from "node:test";
import {
	cameraZoom,
	fittedPhoto,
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
	assert.equal(cameraZoom(0.124), 0.12);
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
