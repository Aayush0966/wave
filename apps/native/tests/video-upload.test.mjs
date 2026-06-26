import assert from "node:assert/strict";
import test from "node:test";
import {
	CLOUDINARY_VIDEO_BYTES,
	DIRECT_VIDEO_PART_BYTES,
	directVideoPart,
	isB2Media,
	MAX_VIDEO_BYTES,
	videoUploadStorage,
} from "../../../packages/db/src/schemas/direct-video.ts";
import {
	MAX_MEDIA_BYTES,
	VIDEO_UPLOAD_PART_BYTES,
	validateMedia,
	videoUploadPart,
} from "../../../packages/db/src/schemas/media.schemas.ts";

test("large videos are split into bounded parts with no gap or empty final part", () => {
	for (const total of [
		VIDEO_UPLOAD_PART_BYTES + 1,
		VIDEO_UPLOAD_PART_BYTES * 2,
		MAX_MEDIA_BYTES,
	]) {
		let received = 0;
		for (let index = 0; ; index++) {
			const part = videoUploadPart(total, index);
			assert.equal(part.offset, received);
			assert.ok(part.size > 0 && part.size <= VIDEO_UPLOAD_PART_BYTES);
			received += part.size;
			if (part.last) {
				assert.equal(received, total);
				assert.equal(videoUploadPart(total, index + 1), null);
				break;
			}
		}
	}
	assert.equal(videoUploadPart(VIDEO_UPLOAD_PART_BYTES, 0), null);
	assert.equal(videoUploadPart(MAX_MEDIA_BYTES + 1, 0), null);
	assert.equal(videoUploadPart(MAX_MEDIA_BYTES, -1), null);
	assert.equal(videoUploadPart(MAX_MEDIA_BYTES, 1.5), null);
});

test("a QuickTime video from the camera or library can be uploaded", () => {
	assert.equal(validateMedia({ type: "video/quicktime", size: 1024 }), null);
});

test("video routing preserves the 25 MiB path and switches to B2 above 100 MB", () => {
	for (const [size, mode] of [
		[0, null],
		[MAX_MEDIA_BYTES, "legacy"],
		[MAX_MEDIA_BYTES + 1, "cloudinary"],
		[CLOUDINARY_VIDEO_BYTES, "cloudinary"],
		[CLOUDINARY_VIDEO_BYTES + 1, "b2"],
		[304 * 1024 * 1024, "b2"],
		[MAX_VIDEO_BYTES, "b2"],
		[MAX_VIDEO_BYTES + 1, null],
	])
		assert.equal(videoUploadStorage(size), mode);
	assert.equal(isB2Media("/api/chat/media/b2-video.mp4"), true);
	assert.equal(isB2Media("/api/chat/media/video.mp4"), false);
});

test("a 304 MiB B2 upload covers the exact bytes and never needs a 39th part", () => {
	const total = 304 * 1024 * 1024;
	for (let number = 1; number <= 38; number++) {
		assert.deepEqual(directVideoPart(total, number), {
			offset: (number - 1) * DIRECT_VIDEO_PART_BYTES,
			size: 8 * 1024 * 1024,
		});
	}
	assert.equal(directVideoPart(total, 39), null);
	assert.deepEqual(directVideoPart(total + 1, 39), { offset: total, size: 1 });
	assert.equal(directVideoPart(CLOUDINARY_VIDEO_BYTES, 1), null);
});
