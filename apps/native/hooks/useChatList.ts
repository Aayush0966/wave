import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { useSharedChatList } from "@wave/state";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { activeChat } from "@/lib/active-chat";
import { apiClient } from "@/lib/api-client";
import { usePreferencesStore } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { prefetchChat } from "@/lib/chat-prefetch";
import { openChat } from "@/lib/navigation";
import { pusherClient } from "@/lib/pusher-client";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { useChatPreferences } from "./useChatPreferences";
import { useMobileServices } from "./useMobileServices";

/** Keeps every conversation live while signed in, and announces messages that arrive elsewhere. */
export function useChatList() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const { preferences, ready } = useChatPreferences(userId);
	const mutedChats = Object.keys(preferences)
		.filter((id) => preferences[id]?.muted)
		.sort();
	useMobileServices(userId, ready ? JSON.stringify(mutedChats) : null);
	const preferencesRef = useRef(preferences);
	preferencesRef.current = preferences;
	const utils = trpc.useUtils();
	const query = trpc.chat.getUserChats.useQuery(undefined, {
		enabled: !!userId,
		refetchOnWindowFocus: true,
		refetchInterval: 60_000,
		staleTime: 30_000,
	});
	const prefetchIds = [...(query.data ?? EMPTY)]
		.sort(
			(a, b) =>
				Number(!!preferences[b.id]?.pinned) -
				Number(!!preferences[a.id]?.pinned),
		)
		.slice(0, 8)
		.map((chat) => chat.id)
		.join(",");
	useEffect(() => {
		if (!userId || !prefetchIds) return;
		let cancelled = false;
		const ids = prefetchIds.split(",");
		const preload = async () => {
			for (let i = 0; i < ids.length && !cancelled; i += 2)
				await Promise.all(
					ids.slice(i, i + 2).map((id) => prefetchChat(utils, id)),
				);
		};
		void preload();
		return () => {
			cancelled = true;
		};
	}, [prefetchIds, userId, utils]);
	const deliveredQueue = useRef(new Set<string>());
	const deliveredTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (deliveredTimer.current) clearTimeout(deliveredTimer.current);
		},
		[],
	);
	useSharedChatList({
		userId,
		chats: query.data ?? EMPTY,
		pusherClient,
		isReading: activeChat.isReading,
		onListChanged: () => {
			void utils.chat.getUserChats.invalidate();
		},
		onDelivered: (chatIds) => {
			for (const id of chatIds) deliveredQueue.current.add(id);
			if (deliveredTimer.current) return;
			deliveredTimer.current = setTimeout(() => {
				deliveredTimer.current = null;
				const batch = [...deliveredQueue.current].slice(0, 100);
				deliveredQueue.current.clear();
				if (!batch.length) return;
				void apiClient.message.markDelivered
					.mutate({ chatIds: batch })
					.catch(() => {});
			}, 150);
		},
		onIncoming: (chat, message) => {
			if (
				AppState.currentState !== "active" ||
				preferencesRef.current[chat.id]?.muted ||
				!usePreferencesStore.getState().bannersEnabled
			)
				return;
			toast(chat.name || chat.title || "New message", {
				description:
					message.content || mediaLabel(message.messageType) || "New message",
				action: {
					label: "Open",
					onPress: () => openChat(chat.id),
				},
			});
		},
	});
	return query;
}

const EMPTY: never[] = [];
