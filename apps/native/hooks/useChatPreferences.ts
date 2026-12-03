import {
	type ChatPreference,
	type ChatPreferences,
	chatPreferenceKey,
	parseChatPreferences,
} from "@wave/state";
import { useCallback, useEffect, useRef, useState } from "react";
import { storage } from "@/lib/storage";
import { toast } from "@/lib/toast";

export type { ChatPreference, ChatPreferences };

const listeners = new Set<() => void>();

export function useChatPreferences(userId: string) {
	const [stored, setStored] = useState<{
		userId: string;
		preferences: ChatPreferences;
	}>({ userId: "", preferences: {} });
	const current = useRef<ChatPreferences>({});
	useEffect(() => {
		let active = true;
		const read = async () => {
			const preferences = parseChatPreferences(
				await storage.get(chatPreferenceKey(userId)),
			);
			if (!active) return;
			current.current = preferences;
			setStored({ userId, preferences });
		};
		void read();
		// Screens share one store on the device; a change on one screen refreshes the others.
		const listener = () => void read();
		listeners.add(listener);
		return () => {
			active = false;
			listeners.delete(listener);
		};
	}, [userId]);
	const update = useCallback(
		(chatId: string, change: Partial<ChatPreference>) => {
			const preferences = {
				...current.current,
				[chatId]: {
					pinned: false,
					muted: false,
					...current.current[chatId],
					...change,
				},
			};
			current.current = preferences;
			setStored({ userId, preferences });
			void storage
				.set(chatPreferenceKey(userId), JSON.stringify(preferences))
				.then((saved) => {
					if (!saved)
						toast.error(
							"This setting will reset when you restart; device storage is unavailable.",
						);
					for (const listener of listeners) listener();
				});
		},
		[userId],
	);
	return {
		ready: !!userId && stored.userId === userId,
		preferences: stored.userId === userId ? stored.preferences : {},
		update,
	};
}
