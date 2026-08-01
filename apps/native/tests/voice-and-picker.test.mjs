import assert from "node:assert/strict";
import test from "node:test";
import {
	GiphyConfigError,
	giphyFile,
	searchGiphy,
} from "../../../apps/web/src/lib/giphy-gifs.ts";
import {
	commonsId,
	gifCredit,
	gifOriginUrl,
	gifPath,
	giphyId,
	validGifId,
} from "../../../packages/db/src/schemas/catalog-gif.ts";
import { MAX_MEDIA_BYTES } from "../../../packages/db/src/schemas/media.schemas.ts";
import { isEmojiMessage } from "../../../packages/db/src/schemas/message.schemas.ts";
import {
	VOICE_BARS,
	voiceShape,
	voiceTime,
} from "../../../packages/db/src/schemas/voice.ts";
import {
	knownNotoGif,
	pickerGroups,
	searchPicker,
} from "../../../packages/state/src/emoji/picker.ts";

test("voiceShape produces 32 bounded finite integer bars", () => {
	const shape = voiceShape(
		[0, 0.25, -1, 2, Number.NaN, Number.POSITIVE_INFINITY],
		0,
	);
	assert.equal(shape.durationMs, 1);
	assert.equal(shape.waveform.length, VOICE_BARS);
	assert.ok(
		shape.waveform.every((n) => Number.isInteger(n) && n >= 0 && n <= 100),
	);
	assert.deepEqual(voiceShape([], Number.NaN), {
		durationMs: 1,
		waveform: Array(VOICE_BARS).fill(0),
	});
});

test("voiceTime formats non-negative mm:ss", () => {
	assert.equal(voiceTime(-5), "0:00");
	assert.equal(voiceTime(Number.NaN), "0:00");
	assert.equal(voiceTime(65.9), "1:05");
});

test("picker catalog groups, emoji search, and Noto GIF lookup", () => {
	assert.ok(pickerGroups.length >= 8);
	assert.ok(knownNotoGif.has("1f602"));
	const laughs = searchPicker("joy", "", true);
	assert.ok(laughs.some((entry) => entry.gifId === "1f602"));
	const allSmileys = searchPicker("", pickerGroups[0] ?? "", false);
	assert.ok(allSmileys.length > 0);
	assert.ok(allSmileys.every((entry) => entry.group === pickerGroups[0]));
});

test("GIF ids, paths, and attributions validate cleanly", () => {
	assert.equal(validGifId("1f602"), true);
	assert.equal(validGifId("1faf1_1f3fb_200d_1faf2_1f3fc"), true);
	assert.equal(validGifId("../secret"), false);
	assert.equal(commonsId("commons-94826271"), "94826271");
	assert.equal(commonsId("commons-0"), undefined);
	assert.equal(giphyId("giphy-abc123XYZ"), "abc123XYZ");
	assert.equal(giphyId("giphy-bad/id"), undefined);
	assert.equal(gifPath("1f602"), "/gifs/noto/1f602");
	assert.equal(gifPath("commons-94826271"), "/gifs/commons/94826271");
	assert.equal(gifPath("giphy-abc123XYZ"), "/gifs/giphy/abc123XYZ");
	assert.match(gifOriginUrl("1f602", true), /512\.webp$/);
	assert.match(gifCredit("/gifs/noto/1f602")?.label ?? "", /Google Noto/);
	assert.match(
		gifCredit("/gifs/commons/94826271")?.url ?? "",
		/curid=94826271/,
	);
	assert.deepEqual(gifCredit("/gifs/giphy/abc123XYZ"), {
		label: "Powered by GIPHY",
		url: "https://giphy.com/gifs/abc123XYZ",
	});
	assert.equal(gifCredit("/api/chat/media/file.gif"), undefined);
});

test("isEmojiMessage matches emoji-only text including keycaps and flags", () => {
	assert.equal(isEmojiMessage("😀 🎉"), true);
	assert.equal(isEmojiMessage("1️⃣ 🇯🇵"), true);
	assert.equal(isEmojiMessage("123"), false);
	assert.equal(isEmojiMessage("hi 😀"), false);
	assert.equal(isEmojiMessage("   "), false);
});

test("GIPHY search validates config, endpoints, host safety, and size limits", async (t) => {
	const originalKey = process.env.GIPHY_API_KEY;
	const originalFetch = globalThis.fetch;
	t.after(() => {
		if (originalKey === undefined) delete process.env.GIPHY_API_KEY;
		else process.env.GIPHY_API_KEY = originalKey;
		globalThis.fetch = originalFetch;
	});

	delete process.env.GIPHY_API_KEY;
	await assert.rejects(() => searchGiphy("loki", 0), GiphyConfigError);

	process.env.GIPHY_API_KEY = "test-giphy-key";
	const seenUrls = [];
	globalThis.fetch = async (url) => {
		seenUrls.push(String(url));
		if (String(url).includes("/v1/gifs/search?")) {
			return new Response(
				JSON.stringify({
					data: [
						{
							id: "Loki123",
							title: "Loki Mischief",
							images: {
								fixed_width: {
									url: "https://media.giphy.com/media/Loki123/200w.gif",
									size: "4096",
								},
								fixed_width_small: {
									url: "https://media.giphy.com/media/Loki123/200w_s.gif",
									size: "1024",
								},
							},
						},
						{
							id: "OversizedFallback",
							title: "Marvel",
							images: {
								fixed_width: {
									url: "https://media0.giphy.com/media/OversizedFallback/huge.gif",
									size: String(MAX_MEDIA_BYTES + 1),
								},
								fixed_width_small: {
									url: "https://media1.giphy.com/media/OversizedFallback/ok.gif",
									size: "5000",
								},
							},
						},
						{
							id: "UntrustedHost",
							title: "Evil",
							images: {
								fixed_width_small: {
									url: "https://evil.example/a.gif",
									size: "512",
								},
							},
						},
					],
					pagination: { total_count: 100, count: 3, offset: 0 },
				}),
				{ status: 200 },
			);
		}
		if (String(url).includes("/v1/gifs/trending?")) {
			return new Response(
				JSON.stringify({
					data: [],
					pagination: { total_count: 0, count: 0, offset: 4990 },
				}),
				{ status: 200 },
			);
		}
		if (/^https:\/\/(media|i)\.giphy\.com\/media\//.test(String(url)))
			return new Response(null, {
				status: String(url).includes("Missing") ? 404 : 200,
				headers: { "content-type": "image/gif", "content-length": "1024" },
			});
		if (String(url).includes("/v1/gifs/Gone"))
			return new Response("{}", { status: 404 });
		return new Response(
			JSON.stringify({
				data: {
					id: "Loki123",
					images: {
						downsized: {
							url: "https://media.giphy.com/media/Loki123/giphy.gif",
							size: String(MAX_MEDIA_BYTES),
						},
					},
				},
			}),
			{ status: 200 },
		);
	};

	const searched = await searchGiphy("loki", 0);
	assert.equal(searched.items.length, 2);
	assert.deepEqual(searched.items[0], {
		gifId: "giphy-Loki123",
		symbol: "giphy-Loki123",
		name: "Loki Mischief",
		group: "GIPHY",
		preview: "https://media.giphy.com/media/Loki123/200w.gif",
	});
	assert.equal(
		searched.items[1]?.preview,
		"https://media1.giphy.com/media/OversizedFallback/ok.gif",
	);
	assert.equal(searched.next, 3);
	assert.match(seenUrls[0] ?? "", /\/v1\/gifs\/search\?.*q=loki/);

	const trending = await searchGiphy("", 4990);
	assert.equal(trending.next, null);
	assert.match(seenUrls[1] ?? "", /\/v1\/gifs\/trending\?/);
	assert.doesNotMatch(seenUrls[1] ?? "", /[?&]q=/);

	assert.equal(await giphyFile("../bad"), undefined);
	assert.equal(
		await giphyFile("Loki123"),
		"https://media.giphy.com/media/Loki123/giphy.gif",
	);
	// GIPHY says it's gone: unavailable, without guessing CDN paths.
	assert.equal(await giphyFile("Gone"), undefined);
	// Without a server key, GIFs still resolve from GIPHY's public CDN.
	delete process.env.GIPHY_API_KEY;
	assert.equal(
		await giphyFile("Loki123"),
		"https://media.giphy.com/media/Loki123/200.gif",
	);
	assert.equal(await giphyFile("Missing"), undefined);
});
