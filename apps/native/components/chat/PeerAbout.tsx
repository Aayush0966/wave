import Ionicons from "@expo/vector-icons/Ionicons";
import { formatReplyTime, localTimeIn } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { IconName } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { describePresence, usePeerPresence } from "@/hooks/usePresence";
import { useTheme } from "@/lib/theme";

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
	const described = describePresence(peer, now, first);
	const status: {
		icon: IconName;
		label: string;
		value: string;
		live?: boolean;
	} = {
		icon:
			described?.kind === "hidden"
				? "eye-off-outline"
				: described?.kind === "online"
					? "radio-button-on"
					: described?.kind === "background"
						? "moon-outline"
						: "time-outline",
		label: "Status",
		value:
			described?.kind === "offline" ? "Offline" : (described?.detail ?? ""),
		live: described?.live,
	};
	const rows = [
		status,
		...(
			[
				[
					"Online since",
					"radio-button-on",
					described?.kind === "offline" ? null : peer.onlineSince,
				],
				["Last opened Wave", "phone-portrait-outline", peer.lastOpenedAt],
				["Last went to background", "moon-outline", peer.lastBackgroundAt],
				["Last seen", "time-outline", peer.lastSeenAt],
			] as const
		).flatMap(([label, icon, at]) =>
			at
				? [
						{
							label,
							icon,
							value: new Date(at).toLocaleString([], {
								dateStyle: "medium",
								timeStyle: "medium",
							}),
						},
					]
				: [],
		),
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
