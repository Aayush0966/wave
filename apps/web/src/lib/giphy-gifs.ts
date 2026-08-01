import { MAX_MEDIA_BYTES } from "@wave/db/schemas/media.schemas";

type GiphyRendition = {
	url?: string;
	size?: string;
};

type GiphyGif = {
	id: string;
	title?: string;
	images?: Record<string, GiphyRendition | undefined>;
};

export class GiphyConfigError extends Error {
	constructor() {
		super(
			"Add GIPHY_API_KEY in .env.local (free key from developers.giphy.com) to search GIFs.",
		);
	}
}

function apiKey() {
	const value = process.env.GIPHY_API_KEY?.trim();
	if (!value) throw new GiphyConfigError();
	return value;
}

function isGiphyMediaUrl(url: string | undefined): url is string {
	if (!url) return false;
	try {
		const parsed = new URL(url);
		return (
			parsed.protocol === "https:" &&
			(parsed.hostname === "giphy.com" ||
				parsed.hostname.endsWith(".giphy.com"))
		);
	} catch {
		return false;
	}
}

function pickRendition(
	images: GiphyGif["images"],
	names: string[],
): string | undefined {
	if (!images) return undefined;
	for (const name of names) {
		const item = images[name];
		const size = Number(item?.size ?? 0);
		if (
			item &&
			isGiphyMediaUrl(item.url) &&
			(!size || size <= MAX_MEDIA_BYTES)
		) {
			return item.url;
		}
	}
	return undefined;
}

export async function searchGiphy(term: string, offset: number) {
	const key = apiKey();
	const endpoint = term ? "search" : "trending";
	const params = new URLSearchParams({
		api_key: key,
		limit: "20",
		offset: String(offset),
		rating: "pg-13",
		...(term ? { q: term, lang: "en" } : {}),
	});
	const response = await fetch(
		`https://api.giphy.com/v1/gifs/${endpoint}?${params}`,
		{
			signal: AbortSignal.timeout(8000),
			next: { revalidate: 300 },
		},
	);
	if (!response.ok)
		throw new Error(
			response.status === 429
				? "GIPHY is busy right now. Try again in a minute."
				: "GIPHY search unavailable",
		);
	const payload = (await response.json()) as {
		data?: GiphyGif[];
		pagination?: { total_count?: number; count?: number; offset?: number };
	};
	const items = (payload.data ?? []).flatMap((gif) => {
		const preview = pickRendition(gif.images, [
			"fixed_width",
			"fixed_width_small",
			"preview_gif",
			"fixed_height_small",
			"downsized",
		]);
		if (!preview || !/^[A-Za-z0-9]{1,64}$/.test(gif.id)) return [];
		return [
			{
				gifId: `giphy-${gif.id}`,
				symbol: `giphy-${gif.id}`,
				name: gif.title?.trim() || "GIPHY GIF",
				group: "GIPHY",
				preview,
			},
		];
	});
	const count = payload.pagination?.count ?? items.length;
	const total = payload.pagination?.total_count ?? 0;
	const nextOffset = offset + count;
	const next =
		count > 0 && nextOffset < Math.min(total, 4999) ? nextOffset : null;
	return { items, next };
}

/**
 * Public CDN renditions every GIPHY GIF has, so a GIF still resolves without an API key
 * (the app can search with its own key while this server has none) or when the API is down.
 * `200.gif` (fixed height) is small and always present; `giphy.gif` is the original.
 */
export const giphyCdnUrls = (id: string) =>
	["media.giphy.com", "i.giphy.com"].flatMap((host) =>
		["200.gif", "giphy.gif"].map(
			(file) => `https://${host}/media/${encodeURIComponent(id)}/${file}`,
		),
	);

async function giphyApiFile(id: string) {
	const key = process.env.GIPHY_API_KEY?.trim();
	if (!key) return null;
	const params = new URLSearchParams({ api_key: key });
	const response = await fetch(
		`https://api.giphy.com/v1/gifs/${encodeURIComponent(id)}?${params}`,
		{
			signal: AbortSignal.timeout(8000),
			next: { revalidate: 3600 },
		},
	);
	if (response.status === 404) return undefined;
	// A bad key or rate limit shouldn't break GIFs; the CDN still has them.
	if (!response.ok) return null;
	const payload = (await response.json()) as { data?: GiphyGif };
	return (
		pickRendition(payload.data?.images, [
			"downsized",
			"downsized_medium",
			"fixed_height",
			"downsized_large",
			"original",
		]) ?? null
	);
}

/** Every URL worth trying for a GIF, best first; empty when GIPHY says it doesn't exist. */
export async function giphyFileCandidates(id: string): Promise<string[]> {
	if (!/^[A-Za-z0-9]{1,64}$/.test(id)) return [];
	const fromApi = await giphyApiFile(id).catch(() => null);
	if (fromApi === undefined) return [];
	return [...new Set([...(fromApi ? [fromApi] : []), ...giphyCdnUrls(id)])];
}

const isGif = (response: Response) =>
	response.ok &&
	!!response.headers.get("content-type")?.startsWith("image/gif") &&
	Number(response.headers.get("content-length") ?? 0) <= MAX_MEDIA_BYTES;

/** Fetches the first rendition that is really a GIF, for streaming back to the app. */
export async function fetchGiphyFile(id: string) {
	for (const url of await giphyFileCandidates(id)) {
		const response = await fetch(url, {
			cache: "no-store",
			// GIPHY's CDN serves WebP to clients that ask for it; Wave stores GIFs.
			headers: { Accept: "image/gif,image/*;q=0.8" },
			signal: AbortSignal.timeout(15000),
		}).catch(() => null);
		if (response && isGif(response)) return response;
		await response?.body?.cancel().catch(() => {});
	}
	return undefined;
}

/** Whether a GIF exists, checked cheaply, before it's sent in a message. */
export async function giphyFile(id: string) {
	for (const url of await giphyFileCandidates(id)) {
		const response = await fetch(url, {
			method: "HEAD",
			headers: { Accept: "image/gif,image/*;q=0.8" },
			signal: AbortSignal.timeout(8000),
		}).catch(() => null);
		if (response && isGif(response)) return url;
	}
	return undefined;
}
