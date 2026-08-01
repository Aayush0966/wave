import assert from "node:assert/strict";
import test from "node:test";
import { galleryBack, readGalleryPage } from "../lib/gallery-albums.ts";

const asset = (filename) => ({ filename });
const pageOptions = (albumId) => ({
	albumId,
	offset: 0,
	limit: 2,
	gifOnly: false,
	photoOnly: false,
	active: () => true,
});

test("an album row selects its native ID even when two albums have the same title", async () => {
	const albums = [
		{ id: "100", title: "Screenshots" },
		{ id: "200", title: "Screenshots" },
	];
	const contents = { 100: [asset("first.png")], 200: [asset("second.png")] };
	const selected = { view: "album", album: albums[1] };
	const result = await readGalleryPage(
		async (id, offset, limit) =>
			(id ? contents[id] : Object.values(contents).flat()).slice(
				offset,
				offset + limit,
			),
		pageOptions(selected.album.id),
	);
	assert.deepEqual(result, {
		items: [asset("second.png")],
		offset: 1,
		more: false,
	});
	const albumList = galleryBack(selected);
	assert.deepEqual(albumList, { view: "albums" });
	const recents = galleryBack(albumList);
	assert.deepEqual(recents, { view: "recent" });
	assert.equal(galleryBack(recents), null);
});

test("filtered pages keep the same album ID and sticker photos skip animated GIF files", async () => {
	const calls = [];
	const photos = await readGalleryPage(
		async (id, offset, limit) => {
			calls.push([id, offset, limit]);
			return offset === 0
				? [asset("a.GIF"), asset("b.gif")]
				: [asset("photo.heic")];
		},
		{ ...pageOptions("chosen"), photoOnly: true },
	);
	assert.deepEqual(calls, [
		["chosen", 0, 2],
		["chosen", 2, 2],
	]);
	assert.deepEqual(photos, {
		items: [asset("photo.heic")],
		offset: 3,
		more: false,
	});
});

test("recents have no album constraint and a dismissed grid stops fetching pages", async () => {
	let calls = 0;
	const result = await readGalleryPage(
		async (id) => {
			assert.equal(id, null);
			calls++;
			return [asset("one.jpg"), asset("two.jpg")];
		},
		{ ...pageOptions(null), gifOnly: true, active: () => false },
	);
	assert.equal(calls, 1);
	assert.deepEqual(result.items, []);
});
