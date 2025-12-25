import catalog from "./catalog.json";

export type PickerEntry = {
	symbol: string;
	name: string;
	group: string;
	preview?: string;
	gifId?: string;
};
export const pickerGroups = Object.keys(catalog);
const entries: PickerEntry[] = Object.entries(catalog).flatMap(
	([group, rows]) =>
		(rows as [string, string, string?][]).map(([symbol, name, gifId]) => ({
			symbol,
			name,
			group,
			gifId,
		})),
);
export const knownNotoGif = new Set(
	entries.flatMap((entry) => (entry.gifId ? [entry.gifId] : [])),
);
export function searchPicker(query: string, group: string, gifs: boolean) {
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	return entries.filter(
		(entry) =>
			(!gifs || entry.gifId) &&
			(!group || entry.group === group) &&
			words.every(
				(word) =>
					entry.name.toLowerCase().includes(word) || entry.symbol === word,
			),
	);
}
