import type { Chat } from "@wave/state";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ActionSheet } from "@/components/ui/Sheet";
import type { ChatPreference } from "@/hooks/useChatPreferences";
import { useChatMenuActions } from "./useChatMenuActions";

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
	const { actions, confirmation, cancelConfirmation, confirm, busy } =
		useChatMenuActions({ chat, preference, onUpdate, leaveOnRemove });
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
				onCancel={cancelConfirmation}
				onConfirm={confirm}
			/>
		</>
	);
}
