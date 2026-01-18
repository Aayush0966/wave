import {
	type ChatPreference,
	type ChatPreferences,
	chatPreferenceKey,
	create,
	parseChatPreferences,
} from "@wave/state";
import { useCallback, useEffect } from "react";
import { storage } from "@/lib/storage";
import { toast } from "@/lib/toast";

export type { ChatPreference, ChatPreferences };

const emptyPreferences: ChatPreferences = {};
const usePreferences = create<Record<string, ChatPreferences>>()(() => ({}));
const loads = new Map<string, Promise<void>>();
const writes = new Map<string, Promise<unknown>>();

function loadPreferences(userId: string) {
	const pending = loads.get(userId);
	if (pending) return pending;
	const load = storage.get(chatPreferenceKey(userId)).then((raw) => {
		usePreferences.setState({ [userId]: parseChatPreferences(raw) });
		loads.delete(userId);
	});
	loads.set(userId, load);
	return load;
}

export function useChatPreferences(userId: string) {
	const stored = usePreferences((state) => state[userId]);
	useEffect(() => {
		if (userId && !stored) void loadPreferences(userId);
	}, [userId, stored]);

	const update = useCallback(
		async (chatId: string, change: Partial<ChatPreference>) => {
			if (!userId) return;
			if (!usePreferences.getState()[userId]) await loadPreferences(userId);
			const current = usePreferences.getState()[userId];
			const preferences = {
				...current,
				[chatId]: {
					pinned: false,
					muted: false,
					...current?.[chatId],
					...change,
				},
			};
			usePreferences.setState({ [userId]: preferences });

			// Preserve tap order on disk when several settings change in quick succession.
			const write = (writes.get(userId) ?? Promise.resolve()).then(() =>
				storage.set(chatPreferenceKey(userId), JSON.stringify(preferences)),
			);
			writes.set(userId, write);
			const saved = await write;
			if (writes.get(userId) !== write) return;
			writes.delete(userId);
			if (!saved)
				toast.error(
					"This setting will reset when you restart. Device storage is unavailable.",
				);
		},
		[userId],
	);

	return {
		ready: !!userId && !!stored,
		preferences: stored ?? emptyPreferences,
		update,
	};
}
