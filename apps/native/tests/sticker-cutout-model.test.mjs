import assert from "node:assert/strict";
import test from "node:test";
import {
	runStickerCutout,
	waitForStickerModel,
} from "../lib/sticker-cutout-model.ts";

test("model availability waits through Play services updates and completes without retry taps", async () => {
	const controller = new AbortController();
	const responses = ["updating_services", "installing", "installing", "ready"];
	const progress = [];
	const outcome = await waitForStickerModel(
		async () => responses.shift(),
		controller.signal,
		(state) => progress.push(state),
		[0, 0, 0],
	);
	assert.equal(outcome, "ready");
	assert.deepEqual(progress, ["updating_services", "installing", "installing"]);
});

test("model setup has a finite budget, and unsupported phones stop immediately", async () => {
	const signal = new AbortController().signal;
	let probes = 0;
	assert.equal(
		await waitForStickerModel(
			async () => {
				probes++;
				return "installing";
			},
			signal,
			() => {},
			[0, 0],
		),
		"setup_timeout",
	);
	assert.equal(probes, 3);
	for (const status of ["unsupported", "needs_services", "setup_failed"]) {
		assert.equal(
			await waitForStickerModel(
				async () => status,
				signal,
				() => assert.fail("terminal states must not retry"),
				[0],
			),
			status,
		);
	}
});

test("closing the sticker editor stops its model wait without applying a late state", async () => {
	const controller = new AbortController();
	let finishProbe;
	const operation = waitForStickerModel(
		() =>
			new Promise((resolve) => {
				finishProbe = resolve;
			}),
		controller.signal,
		() => assert.fail("a closed editor must not render model progress"),
		[0],
	);
	controller.abort();
	finishProbe("installing");
	assert.equal(await operation, null);
});

test("only still-starting models are retried; a photo with no subject is not", async () => {
	const signal = new AbortController().signal;
	let attempts = 0;
	assert.deepEqual(
		await runStickerCutout(
			async () => {
				if (!attempts++) throw { code: "ERR_STICKER_MODEL_LOADING" };
				return "file:///prepared.png";
			},
			signal,
			() => assert.fail("selected cutout must not be discarded"),
			() => {},
			[0],
		),
		{ uri: "file:///prepared.png" },
	);
	assert.equal(attempts, 2);
	assert.deepEqual(
		await runStickerCutout(
			async () => {
				throw { code: "ERR_STICKER_NO_SUBJECT" };
			},
			signal,
			() => {},
			() => assert.fail("no subject must not retry"),
			[0],
		),
		{ uri: null, error: "no_subject" },
	);
});

test("changing the source discards a late native cutout file", async () => {
	const controller = new AbortController();
	const discarded = [];
	let finishCutout;
	const operation = runStickerCutout(
		() =>
			new Promise((resolve) => {
				finishCutout = resolve;
			}),
		controller.signal,
		(uri) => discarded.push(uri),
		() => assert.fail("stale photo must not schedule processing"),
		[0],
	);
	controller.abort();
	finishCutout("file:///old-photo.png");
	assert.equal(await operation, null);
	assert.deepEqual(discarded, ["file:///old-photo.png"]);
});
