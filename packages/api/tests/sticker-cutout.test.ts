import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { renderSticker } from "../src/sticker-storage";

test("subject sticker preserves the subject and transparency without painting a geometric backdrop", async () => {
	const source = await sharp(
		Buffer.from(
			'<svg width="100" height="50"><ellipse cx="50" cy="25" rx="45" ry="20" fill="red"/></svg>',
		),
	)
		.png()
		.toBuffer();
	const result = await renderSticker(source, "cutout");
	const meta = await sharp(result).metadata();
	assert.equal(meta.format, "webp");
	assert.equal(meta.width, 512);
	assert.equal(meta.height, 512);
	const { data, info } = await sharp(result)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const at = (x: number, y: number, channel = 3) =>
		data[(y * info.width + x) * 4 + channel];
	assert.equal(at(20, 20), 0, "contain padding is transparent");
	assert.equal(
		at(16, 146),
		0,
		"background inside the source rectangle stays transparent",
	);
	assert.equal(at(256, 256), 255);
	assert.ok((at(256, 256, 0) ?? 0) > 200, "the foreground survives");
	await assert.rejects(
		renderSticker(await sharp(source).jpeg().toBuffer(), "cutout"),
		/transparent PNG/,
	);
	const legacy = await sharp(await renderSticker(source, "full"))
		.ensureAlpha()
		.raw()
		.toBuffer();
	assert.equal(
		legacy[(256 * 512 + 82) * 4 + 3],
		255,
		"existing shape mode still has its white backing",
	);
});
