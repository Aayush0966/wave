type Entry<T> = {
	uri: string;
	pending: Promise<T | null>;
	image?: T;
};

/** Keep the last photo decoded, and don't let an older request replace it. */
export function createWallpaperCache<T>(decode: (uri: string) => Promise<T>) {
	let entry: Entry<T> | undefined;
	return {
		peek(uri: string) {
			return entry?.uri === uri ? entry.image : undefined;
		},
		warm(uri: string, background = false): Promise<T | null> {
			if (entry?.uri === uri) return entry.pending;
			if (background && entry) return Promise.resolve(null);
			const current: Entry<T> = {
				uri,
				pending: decode(uri).then(
					(image) => {
						current.image = image;
						return image;
					},
					() => {
						if (entry === current) entry = undefined;
						return null;
					},
				),
			};
			entry = current;
			return current.pending;
		},
		forget(uri: string) {
			if (entry?.uri === uri) entry = undefined;
		},
	};
}
