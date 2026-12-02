import { type Chat, useChatStore } from "@wave/state";
import { router } from "expo-router";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ActionSheet, type SheetAction } from "@/components/ui/Sheet";
import type { ChatPreference } from "@/hooks/useChatPreferences";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

/** Conversation options: the same actions and server calls as the web menu, as a sheet. */
export default function ChatItemMenu({
	chat,
	label,
	preference,
	onUpdate,
	visible,
	onClose,
	leaveOnRemove = false,
}: {
	chat: Chat;
	label: string;
	preference?: ChatPreference;
	onUpdate: (change: Partial<ChatPreference>) => void;
	visible: boolean;
	onClose: () => void;
	leaveOnRemove?: boolean;
}) {
	const [confirmation, setConfirmation] = useState<"remove" | "block" | null>(
		null,
	);
	const utils = trpc.useUtils();
	const markRead = trpc.chat.markAsRead.useMutation({
		onSuccess: ({ count }) => {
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
	const actions: SheetAction[] = [
		{
			label: preference?.pinned ? "Unpin conversation" : "Pin conversation",
			icon: preference?.pinned ? "pin-outline" : "pin",
			onPress: () => onUpdate({ pinned: !preference?.pinned }),
		},
		{
			label: preference?.muted ? "Unmute notifications" : "Mute notifications",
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
	];
	return (
		<>
			<ActionSheet
				visible={visible}
				onClose={onClose}
				title={label}
				actions={actions}
			/>
			<ConfirmDialog
				visible={confirmation !== null}
				pending={busy}
				title={
					confirmation === "remove" ? "Remove conversation?" : `Block ${label}?`
				}
				description={
					confirmation === "remove"
						? "Hides this chat from your list. Reopening it or receiving a new message brings it back. The other person's messages are not deleted."
						: "You won't be able to send each other messages. You can unblock this person from the conversation menu."
				}
				confirmLabel={confirmation === "remove" ? "Remove" : "Block"}
				onCancel={() => setConfirmation(null)}
				onConfirm={() => {
					if (confirmation === "remove") remove.mutate({ chatId: chat.id });
					else block.mutate({ chatId: chat.id, blocked: true });
				}}
			/>
		</>
	);
}
