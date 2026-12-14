"use client";
import {
	type ChatFallback,
	resolveChatSummary,
	useChatStore,
} from "@wave/state";
import { Settings } from "lucide-react";
import ChatItemMenu from "@/components/dashboard/chat/ChatItemMenu";
import { useChatPreferences } from "@/hooks/useChatPreferences";

/** Conversation actions rendered inside the chat header (shares menu state with the sidebar). */
export default function ChatHeaderActions({
	userId,
	fallback,
}: {
	userId: string;
	fallback: ChatFallback;
}) {
	const listChat = useChatStore((state) =>
		state.chats.find((item) => item.id === fallback.id),
	);
	const { preferences, update } = useChatPreferences(userId);
	const resolved = resolveChatSummary(listChat, fallback);
	if (!resolved) return null;
	return (
		<ChatItemMenu
			chat={resolved}
			detailsUserId={userId}
			label={resolved.name || resolved.title || "Conversation"}
			preference={preferences[resolved.id]}
			onUpdate={(change) => update(resolved.id, change)}
			trigger={
				<button
					type="button"
					aria-label="Chat settings"
					title="Chat settings"
					className="cursor-pointer rounded-full p-2 text-gray-500 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-text-secondary dark:hover:bg-background-tertiary"
				>
					<Settings size={20} aria-hidden="true" />
				</button>
			}
		/>
	);
}
