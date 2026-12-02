import type { MessageFull } from "@wave/db";
import type { MESSAGE_REACTION_EMOJIS } from "@wave/db/schemas/message.schemas";
import { useChatStore } from "@wave/state";
import { Pressable, View } from "react-native";
import Animated, { Easing, ZoomIn, ZoomOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

export type ReactionEmoji = (typeof MESSAGE_REACTION_EMOJIS)[number];

/** Toggles the current person's reaction, same as the web picker. */
export function useReact(message: MessageFull, currentUserId: string) {
	const ownReaction = message.reacts.find(
		(reaction) => reaction.reactedById === currentUserId,
	);
	const mutation = trpc.message.setReaction.useMutation({
		onSuccess: (update) => {
			useChatStore.getState().applyMessageReaction(update);
		},
		onError: () => toast.error("Could not update reaction. Please try again."),
	});
	const disabled = mutation.isPending || message.id.startsWith("temp-");
	const react = (emoji: ReactionEmoji) => {
		if (disabled) return;
		haptics.tap();
		mutation.mutate({
			messageId: message.id,
			emoji: ownReaction?.emoji === emoji ? null : emoji,
		});
	};
	return { react, ownReaction, disabled };
}

export default function MessageReactions({
	message,
	currentUserId,
	own,
}: {
	message: MessageFull;
	currentUserId: string;
	own: boolean;
}) {
	const { react, ownReaction, disabled } = useReact(message, currentUserId);
	const counts = new Map<string, number>();
	for (const reaction of message.reacts) {
		counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
	}
	if (!counts.size) return null;
	return (
		<View
			className={`-mt-1.5 flex-row flex-wrap gap-1 px-2 ${own ? "justify-end" : "justify-start"}`}
		>
			{Array.from(counts, ([emoji, count]) => {
				const mine = ownReaction?.emoji === emoji;
				return (
					<Animated.View
						key={emoji}
						entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
						exiting={ZoomOut.duration(140)}
					>
						<Pressable
							accessibilityRole="button"
							accessibilityState={{ selected: mine, disabled }}
							accessibilityLabel={`${emoji}, ${count} ${count === 1 ? "reaction" : "reactions"}${mine ? ", remove your reaction" : ", react"}`}
							disabled={disabled}
							onPress={() => react(emoji as ReactionEmoji)}
							className={`h-7 flex-row items-center gap-1 rounded-full border-2 px-2 ${mine ? "border-border bg-raised" : "border-background bg-raised"}`}
						>
							<Text variant="caption">{emoji}</Text>
							{count > 1 && (
								<Text variant="meta" tone="muted">
									{count}
								</Text>
							)}
						</Pressable>
					</Animated.View>
				);
			})}
		</View>
	);
}
