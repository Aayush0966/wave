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
	if (!response.ok) throw new Error("GIPHY search unavailable");
	const payload = (await response.json()) as {
		data?: GiphyGif[];
		pagination?: { total_count?: number; count?: number; offset?: number };
	};
	const items = (payload.data ?? []).flatMap((gif) => {
		const preview = pickRendition(gif.images, [
			"fixed_width_small",
			"fixed_width",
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

export async function giphyFile(id: string) {
	if (!/^[A-Za-z0-9]{1,64}$/.test(id)) return undefined;
	const key = apiKey();
	const params = new URLSearchParams({ api_key: key });
	const response = await fetch(
		`https://api.giphy.com/v1/gifs/${encodeURIComponent(id)}?${params}`,
		{
			signal: AbortSignal.timeout(8000),
			next: { revalidate: 3600 },
		},
	);
	if (response.status === 404) return undefined;
	if (!response.ok) throw new Error("GIPHY lookup unavailable");
	const payload = (await response.json()) as { data?: GiphyGif };
	return pickRendition(payload.data?.images, [
		"downsized",
		"downsized_medium",
		"fixed_height",
		"downsized_large",
		"original",
	]);
}
