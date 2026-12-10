import { useEffect, useState } from "react";
import type { PickerEntry } from "./picker";

type GiphyRendition = { url?: string; size?: string };
type GiphyGif = {
	id: string;
	title?: string;
	images?: Record<string, GiphyRendition | undefined>;
};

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

function pickPreview(images: GiphyGif["images"]): string | undefined {
	if (!images) return undefined;
	for (const name of [
		"fixed_width",
		"fixed_width_small",
		"preview_gif",
		"fixed_height_small",
		"downsized",
	]) {
		const item = images[name];
		if (item && isGiphyMediaUrl(item.url)) return item.url;
	}
	return undefined;
}

function toPickerEntries(data: GiphyGif[] | undefined): PickerEntry[] {
	return (data ?? []).flatMap((gif) => {
		const preview = pickPreview(gif.images);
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
}

class GiphyError extends Error {
	constructor(readonly status: number) {
		super(
			status === 429
				? "GIPHY is busy right now. Try again in a minute."
				: status === 401 || status === 403
					? "The GIPHY key in this build isn't valid."
					: "Could not load GIFs",
		);
	}
}

type Page = { items: PickerEntry[]; next: number | null };

/**
 * GIPHY's free keys allow about 100 searches an hour, and typing a query fires one per
 * pause. Recent pages are reused instead of asked for again.
 */
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; page: Page }>();
function cached(key: string) {
	const hit = cache.get(key);
	if (!hit || Date.now() - hit.at > CACHE_MS) return undefined;
	return hit.page;
}
function remember(key: string, page: Page) {
	cache.delete(key);
	cache.set(key, { at: Date.now(), page });
	while (cache.size > 60) {
		const oldest = cache.keys().next().value;
		if (oldest === undefined) break;
		cache.delete(oldest);
	}
}

async function loadPage(
	base: string,
	giphyKey: string | undefined,
	query: string,
	offset: number,
	signal: AbortSignal,
): Promise<Page> {
	const key = `${query.toLowerCase()}|${offset}`;
	const hit = cached(key);
	if (hit) return hit;
	let page: Page;
	if (giphyKey) {
		try {
			page = await fetchGiphyDirect(giphyKey, query, offset, signal);
		} catch (error) {
			if (signal.aborted) throw error;
			// The app's own key is limited or wrong; the server may have its own.
			page = await fetchFromServer(base, query, offset, signal).catch(() => {
				throw error;
			});
		}
	} else page = await fetchFromServer(base, query, offset, signal);
	remember(key, page);
	return page;
}

async function fetchGiphyDirect(
	key: string,
	query: string,
	offset: number,
	signal: AbortSignal,
): Promise<{ items: PickerEntry[]; next: number | null }> {
	const endpoint = query ? "search" : "trending";
	const params = new URLSearchParams({
		api_key: key,
		limit: "20",
		offset: String(offset),
		rating: "pg-13",
		...(query ? { q: query, lang: "en" } : {}),
	});
	const res = await fetch(
		`https://api.giphy.com/v1/gifs/${endpoint}?${params}`,
		{ signal },
	);
	if (!res.ok) throw new GiphyError(res.status);
	const payload = (await res.json()) as {
		data?: GiphyGif[];
		pagination?: { total_count?: number; count?: number; offset?: number };
	};
	const items = toPickerEntries(payload.data);
	const count = payload.pagination?.count ?? items.length;
	const total = payload.pagination?.total_count ?? 0;
	const nextOffset = offset + count;
	const next =
		count > 0 && nextOffset < Math.min(total, 4999) ? nextOffset : null;
	return { items, next };
}

async function fetchFromServer(
	base: string,
	query: string,
	offset: number,
	signal: AbortSignal,
): Promise<{ items: PickerEntry[]; next: number | null }> {
	const res = await fetch(
		`${base}/api/gifs?q=${encodeURIComponent(query)}&offset=${offset}`,
		{ signal },
	);
	if (!res.ok) {
		const body = (await res.json().catch(() => null)) as {
			error?: unknown;
		} | null;
		throw new Error(
			typeof body?.error === "string" && body.error
				? body.error
				: "Could not load GIFs",
		);
	}
	return (await res.json()) as {
		items: PickerEntry[];
		next: number | null;
	};
}

export function useGifSearch(
	base: string,
	query: string,
	enabled: boolean,
	giphyKey?: string,
) {
	const [page, setPage] = useState({ query, offset: 0, attempt: 0 });
	const [result, setResult] = useState({
		query: "",
		items: [] as PickerEntry[],
		next: null as number | null,
		loading: true,
		error: false,
		errorMessage: null as string | null,
	});
	useEffect(() => {
		if (page.query !== query || (!enabled && page.offset)) {
			setPage({ query, offset: 0, attempt: 0 });
			return;
		}
		if (!enabled) return;
		const controller = new AbortController();
		const offset = page.query === query ? page.offset : 0;
		setResult((prev) => ({
			query,
			items: offset && prev.query === query ? prev.items : [],
			next: null,
			loading: true,
			error: false,
			errorMessage: null,
		}));
		const immediate = !!cached(`${query.toLowerCase()}|${offset}`);
		const timer = setTimeout(
			async () => {
				try {
					const { items, next } = await loadPage(
						base,
						giphyKey,
						query,
						offset,
						controller.signal,
					);
					if (!controller.signal.aborted)
						setResult((prev) => ({
							query,
							items: [
								...new Map(
									[...prev.items, ...items].map((item) => [item.gifId, item]),
								).values(),
							],
							next,
							loading: false,
							error: false,
							errorMessage: null,
						}));
				} catch (err) {
					if (!controller.signal.aborted)
						setResult((prev) => ({
							...prev,
							loading: false,
							error: true,
							errorMessage:
								err instanceof Error && err.message ? err.message : null,
						}));
				}
			},
			immediate ? 0 : query ? 450 : 0,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [base, query, enabled, page, giphyKey]);
	return {
		...result,
		more: () => {
			if (result.next !== null)
				setPage({ query, offset: result.next, attempt: 0 });
		},
		retry: () =>
			setPage((prev) => ({
				query,
				offset: prev.query === query ? prev.offset : 0,
				attempt: prev.attempt + 1,
			})),
	};
}
