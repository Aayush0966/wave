type NativeAlbumRow = { id: string; title: string };

export type GalleryAlbum = {
	id: string;
	title: string;
	sourceIds: string[];
};

export type GalleryLocation =
	| { view: "recent" }
	| { view: "albums" }
	| { view: "album"; album: GalleryAlbum };

export function galleryBack(location: GalleryLocation): GalleryLocation | null {
	if (location.view === "album") return { view: "albums" };
	if (location.view === "albums") return { view: "recent" };
	return null;
}

/** Android can return a bucket row for every asset in it. Distinct buckets
 * with the same display name share a card, but keep all their asset sources. */
export function groupGalleryAlbums(rows: NativeAlbumRow[]): GalleryAlbum[] {
	const grouped = new Map<string, GalleryAlbum>();
	const seen = new Set<string>();
	for (const { id, title: rawTitle } of rows) {
		if (!id || seen.has(id)) continue;
		seen.add(id);
		const title = rawTitle.trim().normalize("NFC");
		const key = title ? `named:${title.toLowerCase()}` : `untitled:${id}`;
		const group = grouped.get(key);
		if (group) group.sourceIds.push(id);
		else
			grouped.set(key, {
				id: key,
				title: title || "Untitled album",
				sourceIds: [id],
			});
	}
	return [...grouped.values()].sort((a, b) => a.title.localeCompare(b.title));
}

type GalleryAsset = {
	id: string;
	filename: string | null;
	creationTime: number | null;
};

type GalleryMode = { gifOnly: boolean; photoOnly: boolean };
type Loader<T> = (
	albumId: string | null,
	offset: number,
	limit: number,
) => Promise<T[]>;

export function matchesGalleryMode(
	filename: string | null,
	{ gifOnly, photoOnly }: GalleryMode,
) {
	const gif = /\.gif$/i.test(filename ?? "");
	return gifOnly ? gif : !photoOnly || !gif;
}

export function newestFirst(a: GalleryAsset, b: GalleryAsset) {
	return (b.creationTime ?? 0) - (a.creationTime ?? 0);
}

type Source<T> = {
	id: string | null;
	offset: number;
	more: boolean;
	buffer: T[];
};

/** Each bucket is fetched newest-first. Merge the heads of its paged streams
 * so same-name albums retain chronological order without loading whole folders. */
export function createGalleryPager<T extends GalleryAsset>(
	load: Loader<T>,
	albumIds: readonly string[] | null,
	mode: GalleryMode,
	pageSize: number,
) {
	let sources: Source<T>[] = (albumIds ? [...new Set(albumIds)] : [null]).map(
		(id) => ({ id, offset: 0, more: true, buffer: [] }),
	);
	const seen = new Set<string>();
	return async (active: () => boolean) => {
		// Failed / canceled pages must not advance any source or lose photos.
		const next = sources.map((source) => ({
			...source,
			buffer: [...source.buffer],
		}));
		const items: T[] = [];
		const picked = new Set<string>();
		while (active() && items.length < pageSize) {
			const empty = next.filter(
				(source) => !source.buffer.length && source.more,
			);
			// Only a few native library queries at once, even for dozens of same-name folders.
			for (let index = 0; active() && index < empty.length; index += 3) {
				await Promise.all(
					empty.slice(index, index + 3).map(async (source) => {
						while (active() && source.more && !source.buffer.length) {
							const result = await load(source.id, source.offset, pageSize);
							source.offset += result.length;
							source.more = result.length === pageSize;
							source.buffer = result.filter((item) =>
								matchesGalleryMode(item.filename, mode),
							);
						}
					}),
				);
			}
			if (!active()) return { items: [], more: true };
			let newest: Source<T> | undefined;
			let head: T | undefined;
			for (const source of next) {
				const entry = source.buffer[0];
				if (entry && (!head || newestFirst(entry, head) < 0)) {
					newest = source;
					head = entry;
				}
			}
			const item = newest?.buffer.shift();
			if (!item) break;
			if (seen.has(item.id) || picked.has(item.id)) continue;
			picked.add(item.id);
			items.push(item);
		}
		if (!active()) return { items: [], more: true };
		sources = next;
		for (const id of picked) seen.add(id);
		return {
			items,
			more: sources.some((source) => source.more || source.buffer.length > 0),
		};
	};
}
