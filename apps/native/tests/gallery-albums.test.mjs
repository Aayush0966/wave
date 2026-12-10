import assert from "node:assert/strict";
import test from "node:test";
import {
	createGalleryPager,
	galleryBack,
	groupGalleryAlbums,
} from "../lib/gallery-albums.ts";

const asset = (id, creationTime, filename = `${id}.png`) => ({
	id,
	creationTime,
	filename,
});
const mode = { gifOnly: false, photoOnly: false };

test("repeated MediaStore rows and same-title folders produce one album card without losing sources", () => {
	const [group, other] = groupGalleryAlbums([
		{ id: "-100", title: "Hackathon" },
		{ id: "-100", title: "Hackathon" },
		{ id: "200", title: " hackathon " },
		{ id: "300", title: "Trips" },
	]);
	assert.equal(group.title, "Hackathon");
	assert.deepEqual(group.sourceIds, ["-100", "200"]);
	assert.deepEqual(other.sourceIds, ["300"]);
	const albums = galleryBack({ view: "album", album: group });
	assert.deepEqual(albums, { view: "albums" });
	const recents = galleryBack(albums);
	assert.deepEqual(recents, { view: "recent" });
	assert.equal(galleryBack(recents), null);
});

test("combined album pages include every bucket, keep order, and suppress repeated assets", async () => {
	const repeated = asset("shared", 4);
	const contents = {
		"-100": [asset("latest", 5), repeated, asset("earliest", 1)],
		200: [repeated, asset("second", 3), asset("third", 2)],
	};
	const next = createGalleryPager(
		async (id, offset, limit) => contents[id].slice(offset, offset + limit),
		["-100", "200"],
		mode,
		2,
	);
	assert.deepEqual(
		(await next(() => true)).items.map(({ id }) => id),
		["latest", "shared"],
	);
	assert.deepEqual(
		(await next(() => true)).items.map(({ id }) => id),
		["second", "third"],
	);
	assert.deepEqual(await next(() => true), {
		items: [contents["-100"][2]],
		more: false,
	});
});

test("photo-only grouped pagination skips GIF files and retains HEIC photos", async () => {
	const calls = [];
	const next = createGalleryPager(
		async (id, offset, limit) => {
			calls.push([id, offset, limit]);
			return offset === 0
				? [asset("a", 4, "a.GIF"), asset("b", 3, "b.gif")]
				: [asset("photo", 1, "photo.heic")];
		},
		["chosen"],
		{ ...mode, photoOnly: true },
		2,
	);
	const page = await next(() => true);
	assert.deepEqual(calls, [
		["chosen", 0, 2],
		["chosen", 2, 2],
	]);
	assert.deepEqual(page, {
		items: [asset("photo", 1, "photo.heic")],
		more: false,
	});
});

test("recents stay unconstrained and a canceled or failed page does not lose a buffered photo", async () => {
	const first = asset("first", 1);
	let active = true;
	let failed = false;
	const next = createGalleryPager(
		async (id, offset) => {
			assert.equal(id, null);
			assert.equal(offset, 0);
			if (!active) throw new Error("A dismissed picker should not query");
			if (failed) throw new Error("permission interrupted");
			active = false;
			return [first];
		},
		null,
		mode,
		2,
	);
	assert.deepEqual(await next(() => active), { items: [], more: true });
	active = true;
	failed = true;
	await assert.rejects(
		next(() => active),
		/permission interrupted/,
	);
	failed = false;
	assert.deepEqual(await next(() => true), { items: [first], more: false });
});
