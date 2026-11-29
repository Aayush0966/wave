import { View } from "react-native";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { Text } from "./Text";

/** Destructive confirmation; it cannot be dismissed while the request is in flight. */
export function ConfirmDialog({
	visible,
	title,
	description,
	confirmLabel,
	pendingLabel = "Saving…",
	pending = false,
	onConfirm,
	onCancel,
}: {
	visible: boolean;
	title: string;
	description: string;
	confirmLabel: string;
	pendingLabel?: string;
	pending?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	const cancel = () => {
		if (!pending) onCancel();
	};
	return (
		<Sheet visible={visible} onClose={cancel}>
			<View className="gap-2 px-2 pb-5">
				<Text variant="title" accessibilityRole="header">
					{title}
				</Text>
				<Text variant="caption" tone="muted">
					{description}
				</Text>
			</View>
			<View className="gap-2">
				<Button
					label={confirmLabel}
					pendingLabel={pendingLabel}
					variant="danger"
					pending={pending}
					onPress={onConfirm}
				/>
				<Button
					label="Cancel"
					variant="secondary"
					disabled={pending}
					onPress={cancel}
				/>
			</View>
		</Sheet>
	);
}
