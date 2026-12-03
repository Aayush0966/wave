import { useState } from "react";

export function usePullToRefresh(load?: () => Promise<unknown>) {
	const [refreshing, setRefreshing] = useState(false);
	return {
		refreshing,
		onRefresh: async () => {
			if (!load || refreshing) return;
			setRefreshing(true);
			try {
				await load();
			} finally {
				setRefreshing(false);
			}
		},
	};
}
