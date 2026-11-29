import { useChatStore } from "@wave/state";
import { useEffect, useReducer } from "react";

/** Names of people typing in a chat; re-renders exactly when the earliest indicator expires. */
export function useTypers(chatId: string, selfParticipantId: string) {
	const typing = useChatStore((state) => state.typingByChat[chatId]);
	const [, refresh] = useReducer((count: number) => count + 1, 0);
	const now = Date.now();
	const active = Object.entries(typing ?? {}).filter(
		([id, item]) => id !== selfParticipantId && item.expiresAt > now,
	);
	const nextExpiry = Math.min(...active.map(([, item]) => item.expiresAt));
	useEffect(() => {
		if (!Number.isFinite(nextExpiry)) return;
		const timer = setTimeout(
			refresh,
			Math.max(0, nextExpiry - Date.now()) + 50,
		);
		return () => clearTimeout(timer);
	}, [nextExpiry]);
	return active.map(([, item]) => item.name);
}
