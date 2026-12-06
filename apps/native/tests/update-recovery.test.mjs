import assert from "node:assert/strict";
import test from "node:test";
import { fetchNativeUpdate } from "../lib/native-update-release.ts";
import { summarizeUpdates } from "../lib/update-status.ts";

const base = "https://github.com/Aayush0966/wave/releases/download/latest/";
const apk = {
	name: "wave-production.apk",
	browser_download_url: `${base}wave-production.apk`,
	size: 1024,
};
const manifest = {
	name: "latest.json",
	browser_download_url: `${base}latest.json`,
};
const update = {
	version: "1.0.2",
	versionCode: 42,
	apkUrl: apk.browser_download_url,
	publishedAt: "2026-12-07T00:00:00Z",
};
const signal = new AbortController().signal;

function releases(assets, body = update) {
	return async (url, options) => {
		assert.equal(options.signal, signal);
		if (url.startsWith("https://api.github.com/"))
			return Response.json({ assets });
		assert.equal(url, manifest.browser_download_url);
		return Response.json(body);
	};
}

test("reads a valid manifest and checks the APK size for both old and new releases", async () => {
	for (const body of [update, { ...update, apkSize: 1024 }]) {
		assert.deepEqual(
			await fetchNativeUpdate(releases([manifest, apk], body), signal),
			{ ...update, apkSize: 1024 },
		);
	}
});

test("reports incomplete, unavailable and inconsistent releases as failures", async () => {
	await assert.rejects(
		fetchNativeUpdate(async () => new Response(null, { status: 404 }), signal),
		/HTTP 404/,
	);
	await assert.rejects(
		fetchNativeUpdate(async () => new Response(null, { status: 503 }), signal),
		/HTTP 503/,
	);
	await assert.rejects(
		fetchNativeUpdate(releases([manifest]), signal),
		/missing/,
	);
	await assert.rejects(
		fetchNativeUpdate(releases([manifest, { ...apk, size: 0 }]), signal),
		/missing/,
	);
	await assert.rejects(
		fetchNativeUpdate(
			releases([manifest, apk], { ...update, apkSize: 512 }),
			signal,
		),
		/does not match/,
	);
	await assert.rejects(
		fetchNativeUpdate(
			releases([manifest, apk], {
				...update,
				apkUrl: "https://example.com/file.apk",
			}),
			signal,
		),
		/does not match/,
	);
	await assert.rejects(
		fetchNativeUpdate(
			releases([manifest, apk], { ...update, versionCode: "42" }),
			signal,
		),
		/versionCode/,
	);
});

test("manual result keeps partial failures visible and preserves available updates", () => {
	const failed = {
		status: "failed",
		message: "Couldn’t check for an Android update.",
	};
	const current = { status: "current" };
	const unsupported = { status: "unsupported" };
	assert.equal(summarizeUpdates(failed, current), failed.message);
	assert.equal(summarizeUpdates(unsupported, current), "You’re up to date.");
	assert.match(
		summarizeUpdates(failed, { status: "ready" }),
		/Restart to apply it.*Couldn’t check/,
	);
	assert.match(
		summarizeUpdates({ status: "available" }, { status: "ready" }),
		/Android update.*Restart/,
	);
});
