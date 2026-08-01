import assert from "node:assert/strict";
import test from "node:test";
import { createWallpaperCache } from "../lib/wallpaper-cache.ts";

test("a warm photo is reused, and a late decode does not replace a newer chat's photo", async () => {
	const jobs = new Map();
	const cache = createWallpaperCache(
		(uri) => new Promise((resolve) => jobs.set(uri, resolve)),
	);
	const first = cache.warm("chat-a");
	assert.equal(first, cache.warm("chat-a"));
	const second = cache.warm("chat-b");
	jobs.get("chat-b")("b pixels");
	await second;
	jobs.get("chat-a")("a pixels");
	await first;
	assert.equal(cache.peek("chat-a"), undefined);
	assert.equal(cache.peek("chat-b"), "b pixels");
});

test("discarding a photo also invalidates its in-flight decode", async () => {
	let finish;
	const cache = createWallpaperCache(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const pending = cache.warm("old-photo");
	cache.forget("old-photo");
	finish("old pixels");
	await pending;
	assert.equal(cache.peek("old-photo"), undefined);
});

test("an unreadable photo can be retried without a restart", async () => {
	let tries = 0;
	const cache = createWallpaperCache(async () => {
		if (!tries++) throw new Error("unreadable");
		return "pixels";
	});
	assert.equal(await cache.warm("photo"), null);
	assert.equal(cache.peek("photo"), undefined);
	assert.equal(await cache.warm("photo"), "pixels");
	assert.equal(cache.peek("photo"), "pixels");
});

test("an idle prewarm does not evict a recently opened chat", async () => {
	const cache = createWallpaperCache(async (uri) => uri);
	await cache.warm("last-opened");
	assert.equal(await cache.warm("first-in-list", true), null);
	assert.equal(cache.peek("last-opened"), "last-opened");
});
