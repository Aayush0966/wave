import assert from "node:assert/strict";
import test from "node:test";
import {
	imageSaveExtension,
	videoSaveExtension,
} from "../lib/media-save-extension.ts";

test("gallery names come from the actual image bytes, even for extensionless or signed URLs", () => {
	assert.equal(
		imageSaveExtension(Uint8Array.from([255, 216, 255, 224])),
		"jpg",
	);
	assert.equal(
		imageSaveExtension(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])),
		"png",
	);
	for (const variant of ["GIF87a", "GIF89a"])
		assert.equal(imageSaveExtension(Buffer.from(variant)), "gif");
	assert.equal(imageSaveExtension(Buffer.from("RIFFxxxxWEBP")), "webp");
});

test("do not send a login page, truncated header or non-image payload to the gallery", () => {
	for (const input of ["", "<!doctype html>", "GIF", "RIFFxxxxWAVE"])
		assert.equal(imageSaveExtension(Buffer.from(input)), null);
});

test("video gallery names preserve the format and ignore query and fragment", () => {
	assert.equal(
		videoSaveExtension("/api/chat/media/movie.mov?token=a#t=1"),
		"mov",
	);
	assert.equal(videoSaveExtension("/api/chat/media/movie.WEBM"), "webm");
	assert.equal(videoSaveExtension("/api/chat/media/b2-movie"), "mp4");
});
