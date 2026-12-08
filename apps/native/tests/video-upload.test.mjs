import assert from "node:assert/strict";
import test from "node:test";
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
