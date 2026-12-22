import Ionicons from "@expo/vector-icons/Ionicons";
import { type Chat, useChatStore } from "@wave/state";
import { Image } from "expo-image";
import { memo } from "react";
import { View } from "react-native";
import Animated, { Easing, ZoomIn } from "react-native-reanimated";
import { Avatar } from "@/components/ui/Avatar";
import { Text } from "@/components/ui/Text";
import { useTypers } from "@/hooks/useTypers";
import { useChatDrafts } from "@/lib/chat-drafts";
import { mediaSource } from "@/lib/chat-media";
import { formatTime, sameDay } from "@/lib/message-format";
import { useTheme } from "@/lib/theme";

function inboxTime(value: string | null, now: number) {
	if (!value || !Number.isFinite(Date.parse(value))) return "";
	const date = new Date(value);
	const today = new Date(now);
	if (sameDay(date, today)) return formatTime(date);
	const yesterday = new Date(now);
	yesterday.setDate(today.getDate() - 1);
	if (sameDay(date, yesterday)) return "Yesterday";
	return date.toLocaleDateString(
		[],
		date.getFullYear() === today.getFullYear()
			? { month: "short", day: "numeric" }
			: { year: "2-digit", month: "numeric", day: "numeric" },
	);
}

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
	const { colors, dark, landscape } = useTheme();
	const online = useChatStore(
		(state) =>
			!!state.presenceByChat[chat.id]?.some((id) => id !== chat.participantId),
	);
	const draft = useChatDrafts((state) => state.drafts[chat.id]?.trim());
	const typers = useTypers(chat.id, chat.participantId);
	const unread = chat.unseenMessageCount > 0;
	const label = chatLabel(chat, name);
	const photo =
		dark && !draft && !typers.length && !chat.isBlocked && chat.lastPhotoUrl;
	const kind =
		chat.lastMessageType === "IMAGE"
			? "image-outline"
			: chat.lastMessageType === "AUDIO"
				? dark
					? "mic-outline"
					: "pulse-outline"
				: null;
	return (
		<View className="min-h-[76px] flex-row items-center gap-3.5 px-1 py-2.5">
			<Avatar name={label} image={chat.image} size="lg" online={online} />
			<View className="flex-1 gap-0.5">
				<View className="flex-row items-center gap-1.5">
					<Text
						variant={landscape && !dark ? "title" : "heading"}
						numberOfLines={1}
						className="shrink"
						style={
							landscape && !dark ? { fontSize: 23, lineHeight: 26 } : undefined
						}
					>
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
				<View className="flex-row items-center gap-3">
					{draft ? (
						<Text
							variant="label"
							tone="accent"
							numberOfLines={1}
							className="flex-1"
						>
							Draft · {draft}
						</Text>
					) : typers.length ? (
						<Text
							variant="label"
							tone="accent"
							numberOfLines={1}
							className="flex-1 italic"
						>
							typing…
						</Text>
					) : (
						<Text
							variant="label"
							tone={unread ? "default" : "muted"}
							numberOfLines={1}
							className="flex-1"
						>
							{kind && <Ionicons name={kind} size={15} color={colors.muted} />}
							{kind ? " " : ""}
							{chat.lastMessage && chat.lastMessageSentBy === chat.participantId
								? "You: "
								: ""}
							{chat.lastMessage || "Start a conversation"}
						</Text>
					)}
				</View>
			</View>
			{photo && (
				<Image
					source={mediaSource(photo)}
					recyclingKey={photo}
					contentFit="cover"
					autoplay={false}
					priority="low"
					cachePolicy="memory"
					style={{ width: 54, height: 40, borderRadius: 7 }}
				/>
			)}
			<View className="min-h-11 max-w-[26%] items-end gap-1">
				<Text
					variant="meta"
					tone="muted"
					numberOfLines={1}
					style={{ fontSize: 12 }}
				>
					{inboxTime(chat.time, now)}
				</Text>
				{unread && (
					<Animated.View
						key={chat.unseenMessageCount}
						entering={ZoomIn.duration(180).easing(Easing.out(Easing.cubic))}
						accessibilityLabel={`${chat.unseenMessageCount} unread messages`}
					>
						<View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-bubble-own px-1.5">
							<Text variant="meta" tone="onAccent">
								{chat.unseenMessageCount > 99 ? "99+" : chat.unseenMessageCount}
							</Text>
						</View>
					</Animated.View>
				)}
			</View>
		</View>
	);
}

export default memo(ChatBox);
