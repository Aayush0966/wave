import assert from "node:assert/strict";
import test from "node:test";
import { fetchNativeUpdate } from "../lib/native-update-release.ts";
import { summarizeUpdates } from "../lib/update-status.ts";

// The manifest fetch reads the server URL from env (lazily, inside
// fetchNativeUpdate), so dummy values are enough here — every request
// below is answered by the mock fetch, never the network.
process.env.EXPO_PUBLIC_SERVER_URL ??= "https://wave.example.test";
process.env.EXPO_PUBLIC_PUSHER_KEY ??= "test-pusher-key";
process.env.EXPO_PUBLIC_PUSHER_CLUSTER ??= "test-cluster";

const manifestUrl = `${process.env.EXPO_PUBLIC_SERVER_URL}/api/updates/latest`;
const apkUrl = "https://dl.lowkeybuilds.dev/wave-production.apk";
const legacyApkUrl =
	"https://github.com/Aayush0966/wave/releases/download/latest/wave-production.apk";
const update = {
	version: "1.0.2",
	versionCode: 42,
	apkUrl,
	publishedAt: "2026-12-07T00:00:00Z",
};
const signal = new AbortController().signal;

function manifestFetch(body = update, status = 200) {
	return async (url, options) => {
		assert.equal(options.signal, signal);
		assert.equal(url, manifestUrl);
		assert.equal(options.headers.Accept, "application/json");
		if (status !== 200) return new Response(null, { status });
		return Response.json(body);
	};
}

test("reads a valid manifest from the Wave server", async () => {
	// The manifest itself must carry apkSize — the old GitHub asset
	// lookup that filled it in is gone.
	for (const apkSize of [1024, 156594382]) {
		assert.deepEqual(
			await fetchNativeUpdate(manifestFetch({ ...update, apkSize }), signal),
			{ ...update, apkSize },
		);
	}
	// The GitHub Releases URL is still accepted for older manifests.
	assert.deepEqual(
		await fetchNativeUpdate(
			manifestFetch({ ...update, apkUrl: legacyApkUrl, apkSize: 1024 }),
			signal,
		),
		{ ...update, apkUrl: legacyApkUrl, apkSize: 1024 },
	);
});

test("reports unavailable and inconsistent manifests as failures", async () => {
	await assert.rejects(
		fetchNativeUpdate(manifestFetch(update, 404), signal),
		/HTTP 404/,
	);
	await assert.rejects(
		fetchNativeUpdate(manifestFetch(update, 503), signal),
		/HTTP 503/,
	);
	await assert.rejects(
		fetchNativeUpdate(manifestFetch({ ...update, apkSize: undefined }), signal),
		/does not match/,
	);
	await assert.rejects(
		fetchNativeUpdate(
			manifestFetch({ ...update, apkUrl: "https://example.com/file.apk" }),
			signal,
		),
		/does not match/,
	);
	await assert.rejects(
		fetchNativeUpdate(
			manifestFetch({ ...update, versionCode: "42" }),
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
