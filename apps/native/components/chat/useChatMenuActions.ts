import { type Chat, useChatStore } from "@wave/state";
import { router } from "expo-router";
import { useState } from "react";
import type { SheetAction } from "@/components/ui/Sheet";
import type { ChatPreference } from "@/hooks/useChatPreferences";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

export type ChatMenuConfirmation = "remove" | "block" | null;

/**
 * Pin / mute / mark-read / block / remove for one conversation.
 * Shared by the inbox menu and the in-chat settings page so both stay in sync.
 * `chat` may be null while the conversation is still loading — then there are
 * no actions and confirming does nothing.
 */
export function useChatMenuActions({
	chat,
	preference,
	onUpdate,
	leaveOnRemove = false,
}: {
	chat: Chat | null;
	preference?: ChatPreference;
	onUpdate: (change: Partial<ChatPreference>) => void;
	leaveOnRemove?: boolean;
}) {
	const [confirmation, setConfirmation] =
		useState<ChatMenuConfirmation>(null);
	const utils = trpc.useUtils();
	const markRead = trpc.chat.markAsRead.useMutation({
		onSuccess: ({ count }) => {
			if (!chat) return;
			const store = useChatStore.getState();
			const unread =
				store.chats.find((item) => item.id === chat.id)?.unseenMessageCount ??
				0;
			store.incrementUnreadCount(chat.id, -Math.min(unread, count));
			void utils.chat.getUserChats.invalidate();
		},
		onError: () =>
			toast.error(
				"Could not mark this conversation as read. Please try again.",
			),
	});
	const remove = trpc.chat.remove.useMutation({
		onSuccess: () => {
			if (!chat) return;
			setConfirmation(null);
			useChatStore
				.getState()
				.setChats(
					useChatStore.getState().chats.filter((item) => item.id !== chat.id),
				);
			utils.chat.getUserChats.setData(undefined, (items) =>
				items?.filter((item) => item.id !== chat.id),
			);
			void utils.chat.getUserChats.invalidate();
			if (leaveOnRemove) router.back();
		},
		onError: () =>
			toast.error("Could not remove this conversation. Please try again."),
	});
	const block = trpc.chat.setBlocked.useMutation({
		onSuccess: (status) => {
			if (!chat) return;
			setConfirmation(null);
			useChatStore
				.getState()
				.setChats(
					useChatStore
						.getState()
						.chats.map((item) =>
							item.id === chat.id ? { ...item, ...status } : item,
						),
				);
			utils.chat.getUserChats.setData(undefined, (items) =>
				items?.map((item) =>
					item.id === chat.id ? { ...item, ...status } : item,
				),
			);
			void utils.chat.getUserChats.invalidate();
			void utils.chat.getChatById.invalidate({ chatId: chat.id });
		},
		onError: () => toast.error("Could not update blocking. Please try again."),
	});
	const busy = remove.isPending || block.isPending;
	const actions: SheetAction[] = chat
		? [
				{
					label: preference?.pinned ? "Unpin conversation" : "Pin conversation",
					icon: preference?.pinned ? "pin-outline" : "pin",
					onPress: () => onUpdate({ pinned: !preference?.pinned }),
				},
				{
					label: preference?.muted
						? "Unmute notifications"
						: "Mute notifications",
					icon: preference?.muted ? "notifications" : "notifications-off",
					onPress: () => onUpdate({ muted: !preference?.muted }),
				},
				{
					label: markRead.isPending ? "Marking as read…" : "Mark as read",
					icon: "checkmark-done",
					disabled: !chat.unseenMessageCount || markRead.isPending,
					onPress: () => markRead.mutate({ chatId: chat.id }),
				},
				...(chat.otherUserId
					? [
							{
								label: chat.blockedByMe ? "Unblock person" : "Block person",
								icon: "ban" as const,
								destructive: true,
								disabled: busy,
								onPress: () =>
									chat.blockedByMe
										? block.mutate({ chatId: chat.id, blocked: false })
										: setConfirmation("block"),
							},
						]
					: []),
				{
					label: "Remove conversation",
					icon: "trash-outline",
					destructive: true,
					disabled: busy,
					onPress: () => setConfirmation("remove"),
				},
			]
		: [];
	const confirm = () => {
		if (!chat) return;
		if (confirmation === "remove") remove.mutate({ chatId: chat.id });
		else if (confirmation === "block")
			block.mutate({ chatId: chat.id, blocked: true });
	};
	return {
		actions,
		confirmation,
		cancelConfirmation: () => setConfirmation(null),
		confirm,
		busy,
	};
}
