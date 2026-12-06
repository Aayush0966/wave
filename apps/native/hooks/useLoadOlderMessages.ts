import { useChatStore } from "@wave/state";
import { useCallback, useEffect, useRef, useState } from "react";
import { deserializeMessage } from "@/lib/deserialize-message";
import { trpc } from "@/lib/trpc-client";

/** Pages history in. An inverted list keeps the reader's place, so no scroll bookkeeping is needed here. */
export function useLoadOlderMessages({
	chatId,
	initialNextCursor,
	initialHasMore,
}: {
	chatId: string;
	initialNextCursor: string | null | undefined;
	initialHasMore: boolean;
}) {
	const [isLoading, setIsLoading] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);
	const [hasMore, setHasMore] = useState(initialHasMore);
	const cursor = useRef(initialNextCursor);
	const more = useRef(initialHasMore);
	const active = useRef(true);
	const inFlight = useRef<Promise<boolean> | null>(null);
	const paged = useRef(false);
	useEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);
	useEffect(() => {
		// A first-page refresh while looking through history must not rewind the older cursor.
		if (paged.current || inFlight.current) return;
		cursor.current = initialNextCursor;
		more.current = initialHasMore;
		setHasMore(initialHasMore);
	}, [initialNextCursor, initialHasMore]);
	const utils = trpc.useUtils();
	const loadMore = useCallback((): Promise<boolean> => {
		if (inFlight.current) return inFlight.current;
		if (!active.current || !more.current || !cursor.current)
			return Promise.resolve(false);
		setIsLoading(true);
		setLoadFailed(false);
		const run = async () => {
			try {
				const page = await utils.message.getMessagesByChatId.fetch({
					chatId,
					cursor: cursor.current ?? undefined,
					limit: 50,
				});
				if (!active.current) return false;
				paged.current = true;
				useChatStore
					.getState()
					.prependMessages(chatId, page.messages.map(deserializeMessage));
				cursor.current = page.nextCursor;
				more.current = page.hasMore;
				setHasMore(page.hasMore);
				return page.messages.length > 0;
			} catch (error) {
				console.error("Error loading older messages:", error);
				if (active.current) setLoadFailed(true);
				return false;
			} finally {
				inFlight.current = null;
				if (active.current) setIsLoading(false);
			}
		};
		inFlight.current = run();
		return inFlight.current;
	}, [chatId, utils]);
	const loadUntilMessage = useCallback(
		async (messageId: string, signal: AbortSignal) => {
			while (active.current && !signal.aborted) {
				if (useChatStore.getState().chatMessages[chatId]?.includes(messageId))
					return true;
				if (!(await loadMore())) return false;
			}
			return false;
		},
		[chatId, loadMore],
	);
	return { loadMore, loadUntilMessage, isLoading, hasMore, loadFailed };
}
