import Ionicons from "@expo/vector-icons/Ionicons";
import { formatLastSeen, formatReplyTime, localTimeIn } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { usePeerPresence } from "@/hooks/usePresence";
import { useTheme } from "@/lib/theme";

const clientNames: Record<string, string> = {
	ios: "iPhone",
	android: "Android phone",
	web: "the web",
};

const partOfDay = (hour: number) =>
	hour < 5
		? "🌙 probably asleep"
		: hour < 12
			? "☀️ morning"
			: hour < 17
				? "🌤️ afternoon"
				: hour < 22
					? "🌆 evening"
					: "🌙 late night";

/** Everything we know about how and when they're around. */
export default function PeerAbout({
	userId,
	name,
}: {
	userId: string;
	name: string;
}) {
	const { colors } = useTheme();
	const now = new Date(useNow(30_000));
	const peer = usePeerPresence(userId);
	if (!peer) return null;
	const local = localTimeIn(peer.timeZone, now);
	const first = name.split(" ")[0] || name;
	const status: {
		icon: IconName;
		label: string;
		value: string;
		live?: boolean;
	} = peer.hidden
		? {
				icon: "eye-off-outline",
				label: "Status",
				value:
					peer.hiddenBy === "yours"
						? "Hidden because you turned off last seen"
						: `${first} keeps last seen private`,
			}
		: peer.state === "active"
			? {
					icon: "radio-button-on",
					label: "Status",
					value: `Online${peer.client && clientNames[peer.client] ? ` on ${clientNames[peer.client]}` : ""}`,
					live: true,
				}
			: peer.state === "background"
				? {
						icon: "moon-outline",
						label: "Status",
						value: "Away · Wave is in the background",
					}
				: {
						icon: "time-outline",
						label: "Last seen",
						value: peer.lastSeenAt
							? `${formatLastSeen(peer.lastSeenAt, now)}${peer.client && clientNames[peer.client] ? ` on ${clientNames[peer.client]}` : ""}`
							: "A while ago",
					};
	const rows = [
		status,
		...(local
			? [
					{
						icon: "globe-outline" as IconName,
						label: `${first}'s time`,
						value: `${local.time} · ${partOfDay(local.hour)}`,
						hint: local.difference,
					},
				]
			: []),
		...(peer.typicalReplySeconds !== null
			? [
					{
						icon: "chatbubbles-outline" as IconName,
						label: "Usually replies in",
						value: formatReplyTime(peer.typicalReplySeconds),
					},
				]
			: []),
	];
	return (
		<Animated.View entering={FadeIn.duration(200)} className="gap-2">
			<Text variant="label" accessibilityRole="header">
				About
			</Text>
			<View className="overflow-hidden rounded-2xl bg-raised">
				{rows.map((row, index) => (
					<View
						key={row.label}
						accessible
						accessibilityLabel={`${row.label}: ${row.value}`}
						className={`flex-row items-center gap-3 px-4 py-3 ${index ? "border-border border-t" : ""}`}
					>
						<Ionicons
							name={row.icon}
							size={18}
							color={"live" in row && row.live ? colors.accent : colors.muted}
						/>
						<View className="flex-1">
							<Text variant="meta" tone="muted">
								{row.label}
							</Text>
							<Text variant="label">{row.value}</Text>
							{"hint" in row && row.hint ? (
								<Text variant="caption" tone="subtle">
									{row.hint}
								</Text>
							) : null}
						</View>
					</View>
				))}
			</View>
		</Animated.View>
	);
}
