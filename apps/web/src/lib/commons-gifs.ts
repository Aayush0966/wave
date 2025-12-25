import { MAX_MEDIA_BYTES } from "@wave/db/schemas/media.schemas";

type Page = {
	pageid: number;
	title: string;
	index?: number;
	imageinfo?: { mime: string; size: number; url: string; thumburl?: string }[];
};
async function query(parameters: Record<string, string>) {
	const args = new URLSearchParams({
		action: "query",
		format: "json",
		formatversion: "2",
		prop: "imageinfo",
		iiprop: "mime|size|url",
		...parameters,
	});
	const response = await fetch(
		`https://commons.wikimedia.org/w/api.php?${args}`,
		{
			headers: { "User-Agent": "WaveChat/1.0 (Wikimedia Commons GIF picker)" },
			signal: AbortSignal.timeout(8000),
			next: { revalidate: 3600 },
		},
	);
	if (!response.ok) throw new Error("GIF search unavailable");
	const data = (await response.json()) as {
		error?: unknown;
		query?: { pages?: Page[] };
		continue?: { gsroffset?: number };
	};
	if (data.error) throw new Error("GIF search unavailable");
	return {
		pages: data.query?.pages ?? [],
		next: data.continue?.gsroffset ?? null,
	};
}
function allowed(page: Page) {
	const info = page.imageinfo?.[0];
	return info &&
		info.mime === "image/gif" &&
		info.size > 0 &&
		info.size <= MAX_MEDIA_BYTES &&
		info.url.startsWith("https://upload.wikimedia.org/")
		? info
		: undefined;
}
export async function searchCommons(term: string, offset: number) {
	const { pages, next } = await query({
		generator: "search",
		gsrsearch: `${term || "animation"} filemime:gif`,
		gsrnamespace: "6",
		gsrlimit: "16",
		gsroffset: String(offset),
		iiurlwidth: "160",
	});
	return {
		items: pages
			.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
			.flatMap((page) => {
				const info = allowed(page);
				if (!info) return [];
				return [
					{
						gifId: `commons-${page.pageid}`,
						symbol: `commons-${page.pageid}`,
						name: page.title.replace(/^File:/, "").replace(/\.gif$/i, ""),
						group: "Wikimedia",
						preview: info.thumburl || info.url,
					},
				];
			}),
		next,
	};
}
export async function commonsFile(id: string) {
	const { pages } = await query({ pageids: id });
	return pages[0] && allowed(pages[0])?.url;
}
