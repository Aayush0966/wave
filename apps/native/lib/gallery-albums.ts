export type GalleryAlbum = { id: string; title: string };

export type GalleryLocation =
	| { view: "recent" }
	| { view: "albums" }
	| { view: "album"; album: GalleryAlbum };

export function galleryBack(location: GalleryLocation): GalleryLocation | null {
	if (location.view === "album") return { view: "albums" };
	if (location.view === "albums") return { view: "recent" };
	return null;
}

export async function readGalleryPage<T extends { filename: string | null }>(
	load: (albumId: string | null, offset: number, limit: number) => Promise<T[]>,
	{
		albumId,
		offset,
		limit,
		gifOnly,
		photoOnly,
		active,
	}: {
		albumId: string | null;
		offset: number;
		limit: number;
		gifOnly: boolean;
		photoOnly: boolean;
		active: () => boolean;
	},
) {
	let items: T[];
	let more: boolean;
	do {
		const assets = await load(albumId, offset, limit);
		more = assets.length === limit;
		offset += assets.length;
		items = gifOnly
			? assets.filter((asset) => /\.gif$/i.test(asset.filename ?? ""))
			: photoOnly
				? assets.filter((asset) => !/\.gif$/i.test(asset.filename ?? ""))
				: assets;
	} while (active() && items.length === 0 && more);
	return { items, more, offset };
}
