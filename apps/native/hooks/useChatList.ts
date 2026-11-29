import { useSharedChatList } from "@wave/state";
import { router } from "expo-router";
import { useRef } from "react";
import { activeChat } from "@/lib/active-chat";
import { usePreferencesStore } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { pusherClient } from "@/lib/pusher-client";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { useChatPreferences } from "./useChatPreferences";

/** Keeps every conversation live while signed in, and announces messages that arrive elsewhere. */
export function useChatList() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const { preferences } = useChatPreferences(userId);
	const preferencesRef = useRef(preferences);
	preferencesRef.current = preferences;
	const utils = trpc.useUtils();
	const query = trpc.chat.getUserChats.useQuery(undefined, {
		enabled: !!userId,
		refetchOnWindowFocus: true,
		refetchInterval: 15000,
		staleTime: 0,
	});
	useSharedChatList({
		userId,
		chats: query.data ?? EMPTY,
		pusherClient,
		isReading: activeChat.isReading,
		onListChanged: () => {
			void utils.chat.getUserChats.invalidate();
		},
		onIncoming: (chat, message) => {
			if (
				preferencesRef.current[chat.id]?.muted ||
				!usePreferencesStore.getState().bannersEnabled
			)
				return;
			toast(chat.name || chat.title || "New message", {
				description:
					message.content ||
					(message.messageType === "IMAGE"
						? "Shared a photo"
						: "Shared a video"),
				action: {
					label: "Open",
					onPress: () =>
						router.push({
							pathname: "/chat/[chatId]",
							params: { chatId: chat.id },
						}),
				},
			});
		},
	});
	return query;
}

const EMPTY: never[] = [];
