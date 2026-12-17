import Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageFull } from "@wave/db";
import { useChatStore } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { IconName } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";

const stamp = (value: Date | string) => {
	const date = new Date(value);
	const today = new Date();
	const sameDay = date.toDateString() === today.toDateString();
	const time = date.toLocaleTimeString([], {
		hour: "numeric",
		minute: "2-digit",
		second: "2-digit",
	});
	return sameDay
		? `Today at ${time}`
		: `${date.toLocaleDateString([], {
				weekday: "short",
				month: "short",
				day: "numeric",
				...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }),
			})} at ${time}`;
};

const gap = (from: Date | string, to: Date | string) => {
	const seconds = Math.max(
		0,
		Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000),
	);
	if (seconds < 60) return `${seconds}s later`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min later`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours} h later`;
	return `${Math.round(hours / 24)} days later`;
};

/** When a message was sent, reached their phone, was read and was changed. */
export default function MessageInfoSheet({
	message: initial,
	visible,
	currentUserId,
	participantNames,
	onClose,
	onClosed,
}: {
	message: MessageFull | null;
	visible: boolean;
	onClosed?: () => void;
	currentUserId: string;
	participantNames: Readonly<Record<string, string>>;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const live = useChatStore((state) =>
		initial ? state.messagesById[initial.id] : undefined,
	);
	const message = live ?? initial;
	if (!message) return null;
	const own = message.senderId === currentUserId;
	const seen = message.seenBy
		.filter((item) => item.chatParticipantId !== message.senderId)
		.sort(
			(a, b) => new Date(a.seenAt).getTime() - new Date(b.seenAt).getTime(),
		);
	const firstSeen = seen[0];
	const rows: {
		icon: IconName;
		label: string;
		value: string;
		hint?: string;
		tint?: string;
	}[] = [
		{
			icon: "paper-plane-outline",
			label: own
				? "Sent"
				: `Sent by ${participantNames[message.senderId] ?? "them"}`,
			value: stamp(message.createdAt),
		},
		{
			icon: "checkmark-done-outline",
			label: "Delivered",
			value: message.deliveredAt
				? stamp(message.deliveredAt)
				: firstSeen
					? stamp(firstSeen.seenAt)
					: "Not yet",
			hint: message.deliveredAt
				? gap(message.createdAt, message.deliveredAt)
				: undefined,
		},
		{
			icon: "eye-outline",
			label: "Read",
			value: firstSeen ? stamp(firstSeen.seenAt) : "Not yet",
			hint: firstSeen ? gap(message.createdAt, firstSeen.seenAt) : undefined,
			tint: firstSeen ? colors.accentInk : undefined,
		},
		...(message.editedAt
			? [
					{
						icon: "create-outline" as IconName,
						label: "Edited",
						value: stamp(message.editedAt),
					},
				]
			: []),
	];
	const reactions = message.reacts;
	return (
		<Sheet
			visible={visible}
			onClose={onClose}
			onClosed={onClosed}
			title="Message info"
		>
			<View className="gap-2 pb-2">
				{rows.map((row, index) => (
					<Animated.View
						key={row.label}
						entering={FadeInDown.delay(index * 40).duration(200)}
					>
						<View className="flex-row items-center gap-3 rounded-2xl bg-raised px-3 py-3">
							<View className="h-9 w-9 items-center justify-center rounded-full bg-surface">
								<Ionicons
									name={row.icon}
									size={18}
									color={row.tint ?? colors.foreground}
								/>
							</View>
							<View className="flex-1">
								<Text variant="caption" tone="muted">
									{row.label}
								</Text>
								<Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
									{row.value}
								</Text>
							</View>
							{row.hint && (
								<Text variant="meta" tone="subtle">
									{row.hint}
								</Text>
							)}
						</View>
					</Animated.View>
				))}
				{reactions.length > 0 && (
					<Animated.View
						entering={FadeInDown.delay(rows.length * 40).duration(200)}
						className="gap-2 rounded-2xl bg-raised px-3 py-3"
					>
						<Text variant="caption" tone="muted">
							Reactions
						</Text>
						{reactions.map((react) => (
							<View key={react.id} className="flex-row items-center gap-3">
								<Text style={{ fontSize: 20, lineHeight: 26 }}>
									{react.emoji}
								</Text>
								<Text variant="label">
									{react.reactedById === currentUserId
										? "You"
										: (participantNames[react.reactedById] ?? "Someone")}
								</Text>
							</View>
						))}
					</Animated.View>
				)}
			</View>
		</Sheet>
	);
}
