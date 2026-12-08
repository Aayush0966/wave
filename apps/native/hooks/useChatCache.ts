import {
	type DehydratedState,
	hashKey,
	hydrate,
	type QueryKey,
} from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import { useChatStore } from "@wave/state";
import { useLayoutEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { env } from "@/lib/env";
import { describeError, logError } from "@/lib/logger";
import { queryClient } from "@/lib/query-client";
import { storage } from "@/lib/storage";
import { trpc } from "@/lib/trpc-client";

const maxAge = 24 * 60 * 60_000;
const maxQueries = 81;
const maxCharacters = 400_000;
const inboxKey = getQueryKey(trpc.chat.getUserChats, undefined, "query");
const roomPath = hashKey(getQueryKey(trpc.chat.getChatById));
const pagePath = hashKey(getQueryKey(trpc.message.getMessagesByChatId));
const storageKey = (userId: string) =>
	`wave-chat-cache:v1:${env.serverUrl}:${userId}`;

function cachedChatId(key: QueryKey) {
	const path = hashKey(key.slice(0, 1));
	if (path !== roomPath && path !== pagePath) return;
	const query = key[1] as { type?: string; input?: Record<string, unknown> };
	if (
		query?.type === "query" &&
		query.input &&
		typeof query.input.chatId === "string" &&
		Object.keys(query.input).length === 1
	)
		return query.input.chatId;
}

type Snapshot = DehydratedState["queries"][number];

function persistChatCache(userId: string) {
	const key = storageKey(userId);
	const inboxHash = hashKey(inboxKey);
	const snapshots = new Map<string, Snapshot>();
	const serialized = new WeakMap<Snapshot, string>();
	const deniedDuringRestore = new Set<string>();
	let restoring = true;
	let cancelled = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let writes = Promise.resolve();
	const save = () => {
		clearTimeout(timer);
		timer = undefined;
		let characters = 0;
		const entries: string[] = [];
		const now = Date.now();
		for (const entry of [...snapshots.values()].sort(
			(a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt,
		)) {
			if (
				now - entry.state.dataUpdatedAt > maxAge ||
				entries.length >= maxQueries
			) {
				snapshots.delete(entry.queryHash);
				continue;
			}
			const json = serialized.get(entry) ?? JSON.stringify(entry);
			if (characters + json.length > maxCharacters) {
				snapshots.delete(entry.queryHash);
				continue;
			}
			serialized.set(entry, json);
			characters += json.length;
			entries.push(json);
		}
		writes = writes.then(async () => {
			await storage.set(key, `[${entries.join(",")}]`);
		});
	};
	const restore = async () => {
		const stored = await storage.get(key);
		if (cancelled) return;
		try {
			const entries: Snapshot[] = stored ? JSON.parse(stored) : [];
			for (const entry of entries) {
				const chatId = cachedChatId(entry.queryKey);
				if (
					!snapshots.has(entry.queryHash) &&
					(!chatId || !deniedDuringRestore.has(chatId)) &&
					Date.now() - entry.state.dataUpdatedAt <= maxAge
				)
					snapshots.set(entry.queryHash, entry);
			}
			hydrate(
				queryClient,
				{ queries: [...snapshots.values()] },
				{ defaultOptions: { queries: { gcTime: maxAge } } },
			);
		} catch {
			// A corrupt snapshot should not prevent saving fresh results.
		} finally {
			restoring = false;
			deniedDuringRestore.clear();
		}
	};
	const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
		if (event.type !== "updated") return;
		const { query, action } = event;
		const chatId = cachedChatId(query.queryKey);
		if (!chatId && query.queryHash !== inboxHash) return;
		if (action.type === "success") {
			snapshots.set(query.queryHash, {
				queryHash: query.queryHash,
				queryKey: query.queryKey,
				// Show the snapshot immediately and check the server on mount.
				state: { ...query.state, isInvalidated: true },
			});
		} else if (
			chatId &&
			action.type === "error" &&
			action.error instanceof TRPCClientError &&
			["NOT_FOUND", "FORBIDDEN"].includes(action.error.data?.code)
		) {
			if (restoring) deniedDuringRestore.add(chatId);
			for (const entry of snapshots.values()) {
				if (cachedChatId(entry.queryKey) === chatId)
					snapshots.delete(entry.queryHash);
			}
		} else return;
		clearTimeout(timer);
		timer = setTimeout(save, 250);
	});
	void restore().catch((error: unknown) => {
		logError("cache", "Could not restore chat history", describeError(error));
	});
	const appState = AppState.addEventListener("change", (state) => {
		if (state !== "active" && timer) save();
	});
	return () => {
		cancelled = true;
		unsubscribe();
		appState.remove();
		clearTimeout(timer);
		return writes;
	};
}

export function useChatCache(userId: string) {
	const [cacheOwner, setCacheOwner] = useState<string | null>(null);
	const previous = useRef<{ userId: string; writes: Promise<void> } | null>(
		null,
	);
	useLayoutEffect(() => {
		if (Platform.OS === "web") return;
		const prior = previous.current;
		if (prior && prior.userId !== userId) {
			queryClient.clear();
			useChatStore.setState(useChatStore.getInitialState(), true);
			void prior.writes.then(() => storage.remove(storageKey(prior.userId)));
			previous.current = null;
		}
		setCacheOwner(userId);
		if (!userId) return;
		const stop = persistChatCache(userId);
		return () => {
			previous.current = { userId, writes: stop() };
		};
	}, [userId]);
	// Existing state belongs to the previous account until the layout effect clears it.
	return Platform.OS === "web" || !cacheOwner || userId === cacheOwner;
}
