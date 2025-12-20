"use client";
import {
	type ChatPreference,
	type ChatPreferences,
	chatPreferenceKey,
	parseChatPreferences,
} from "@wave/state";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type { ChatPreference, ChatPreferences };

export function useChatPreferences(userId: string) {
	const [stored, setStored] = useState<{
		userId: string;
		preferences: ChatPreferences;
	}>({ userId, preferences: {} });
	const current = useRef<ChatPreferences>({});
	useEffect(() => {
		const key = chatPreferenceKey(userId);
		const read = () => {
			let preferences: ChatPreferences = {};
			try {
				preferences = parseChatPreferences(window.localStorage.getItem(key));
			} catch {}
			current.current = preferences;
			setStored({ userId, preferences });
		};
		read();
		const onStorage = (event: StorageEvent) => {
			if (event.key === key || event.key === null) read();
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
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
			try {
				window.localStorage.setItem(
					chatPreferenceKey(userId),
					JSON.stringify(preferences),
				);
			} catch {
				toast.error(
					"This setting will reset when you reload; browser storage is unavailable.",
				);
			}
		},
		[userId],
	);
	return {
		preferences: stored.userId === userId ? stored.preferences : {},
		update,
	};
}
