import { useEffect, useState } from "react";
import type { PickerEntry } from "./picker";
export function useGifSearch(base: string, query: string, enabled: boolean) {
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
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(
					`${base}/api/gifs?q=${encodeURIComponent(query)}&offset=${offset}`,
					{ signal: controller.signal },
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
				const { items, next } = (await res.json()) as {
					items: PickerEntry[];
					next: number | null;
				};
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
		}, 250);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [base, query, enabled, page]);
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
