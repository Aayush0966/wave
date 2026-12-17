import Ionicons from "@expo/vector-icons/Ionicons";
import { type Chat, formatChatTime, useChatStore } from "@wave/state";
import { memo } from "react";
import { View } from "react-native";
import Animated, { Easing, ZoomIn } from "react-native-reanimated";
import { Avatar } from "@/components/ui/Avatar";
import { Text } from "@/components/ui/Text";
import { useTypers } from "@/hooks/useTypers";
import { useChatDrafts } from "@/lib/chat-drafts";
import { useTheme } from "@/lib/theme";

export const chatLabel = (chat: Chat, selfName: string) =>
	chat.title || chat.name || selfName || "Unknown";

function ChatBox({
	chat,
	name,
	now,
	pinned = false,
	muted = false,
}: {
	chat: Chat;
	name: string;
	now: number;
	pinned?: boolean;
	muted?: boolean;
}) {
	const { colors } = useTheme();
	const online = useChatStore(
		(state) =>
			!!state.presenceByChat[chat.id]?.some((id) => id !== chat.participantId),
	);
	const draft = useChatDrafts((state) => state.drafts[chat.id]?.trim());
	const typers = useTypers(chat.id, chat.participantId);
	const unread = chat.unseenMessageCount > 0;
	const label = chatLabel(chat, name);
	return (
		<View className="min-h-[76px] flex-row items-center gap-3.5 px-3.5 py-3">
			<Avatar name={label} image={chat.image} size="lg" online={online} />
			<View className="flex-1 gap-0.5">
				<View className="flex-row items-center gap-2">
					<View className="flex-1 flex-row items-center gap-1.5">
						<Text variant="heading" numberOfLines={1} className="shrink">
							{label}
						</Text>
						{pinned && (
							<Ionicons
								name="pin"
								size={13}
								color={colors.subtle}
								accessibilityLabel="Pinned"
							/>
						)}
						{muted && (
							<Ionicons
								name="notifications-off"
								size={13}
								color={colors.subtle}
								accessibilityLabel="Notifications muted"
							/>
						)}
						{chat.blockedByMe && (
							<Ionicons
								name="ban"
								size={13}
								color={colors.subtle}
								accessibilityLabel="Blocked"
							/>
						)}
					</View>
					<Text variant="meta" tone={unread ? "accent" : "subtle"}>
						{chat.time ? formatChatTime(chat.time, now) : ""}
					</Text>
				</View>
				<View className="flex-row items-center gap-3">
					{draft ? (
						<Text
							variant="caption"
							tone="accent"
							numberOfLines={1}
							className="flex-1"
						>
							Draft · {draft}
						</Text>
					) : typers.length ? (
						<Text
							variant="caption"
							tone="accent"
							numberOfLines={1}
							className="flex-1"
						>
							typing…
						</Text>
					) : (
						<Text
							variant="caption"
							tone={unread ? "default" : "muted"}
							numberOfLines={1}
							className="flex-1"
						>
							{chat.lastMessage && chat.lastMessageSentBy === chat.participantId
								? "You: "
								: ""}
							{chat.lastMessage || "Start a conversation"}
						</Text>
					)}
					{unread && (
						<Animated.View
							key={chat.unseenMessageCount}
							entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
							accessibilityLabel={`${chat.unseenMessageCount} unread messages`}
						>
							<View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-bubble-own px-1.5">
								<Text variant="meta" tone="onAccent">
									{chat.unseenMessageCount > 99
										? "99+"
										: chat.unseenMessageCount}
								</Text>
							</View>
						</Animated.View>
					)}
				</View>
			</View>
		</View>
	);
}

export default memo(ChatBox);
