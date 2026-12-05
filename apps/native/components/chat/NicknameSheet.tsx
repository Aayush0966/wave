import { MAX_NICKNAME_LENGTH } from "@wave/db/schemas/together.schemas";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const SUGGESTIONS = ["Babe", "My love", "Sunshine", "Honey", "Jaan", "Cutie"];

/** A name only you see, everywhere they appear: the chat list, this chat and notifications. */
export default function NicknameSheet({
	visible,
	chatId,
	userId,
	realName,
	nickname,
	onClose,
}: {
	visible: boolean;
	chatId: string;
	userId: string;
	realName: string;
	nickname: string | null;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const utils = trpc.useUtils();
	const [value, setValue] = useState(nickname ?? "");
	const save = trpc.user.setNickname.useMutation({
		onSuccess: (_, input) => {
			haptics.send();
			void utils.chat.getUserChats.invalidate();
			void utils.chat.getChatById.invalidate({ chatId });
			void utils.presence.get.invalidate();
			toast.success(
				input.nickname ? `Saved as ${input.nickname}` : "Nickname removed",
			);
			onClose();
		},
		onError: (error) => toast.error(error.message),
	});
	const trimmed = value.trim();
	return (
		<Sheet
			visible={visible}
			onClose={onClose}
			onClosed={() => setValue(nickname ?? "")}
			title="Nickname"
		>
			<View className="gap-3 pb-2">
				<Text variant="caption" tone="muted">
					Only you see this. It replaces {realName} in your chats and
					notifications.
				</Text>
				<TextInput
					accessibilityLabel="Nickname"
					autoFocus
					value={value}
					onChangeText={setValue}
					placeholder={realName}
					placeholderTextColor={colors.subtle}
					selectionColor={colors.accent}
					maxLength={MAX_NICKNAME_LENGTH}
					returnKeyType="done"
					onSubmitEditing={() =>
						trimmed && save.mutate({ userId, nickname: trimmed })
					}
					className="h-[52px] rounded-md border border-border bg-surface px-4 font-sans text-base text-foreground"
				/>
				<View className="flex-row flex-wrap gap-2">
					{SUGGESTIONS.map((suggestion) => (
						<Button
							key={suggestion}
							label={suggestion}
							compact
							variant={suggestion === trimmed ? "primary" : "secondary"}
							onPress={() => {
								haptics.tap();
								setValue(suggestion);
							}}
						/>
					))}
				</View>
				<Button
					label="Save"
					pending={save.isPending}
					disabled={!trimmed || trimmed === nickname}
					onPress={() => save.mutate({ userId, nickname: trimmed })}
				/>
				{nickname && (
					<Button
						label={`Use ${realName}`}
						variant="ghost"
						disabled={save.isPending}
						onPress={() => save.mutate({ userId, nickname: null })}
					/>
				)}
			</View>
		</Sheet>
	);
}
