import { useChatStore } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { describePresence, usePeerPresence } from "@/hooks/usePresence";
import { useTypers } from "@/hooks/useTypers";

/** Typing or recording while it's happening, otherwise online or last seen. */
export default function ChatPresence({
	chatId,
	senderId,
	peerUserId,
}: {
	chatId: string;
	senderId: string;
	peerUserId?: string;
}) {
	const now = useNow(15_000);
	const recording = useChatStore((state) => {
		const people = state.activityByChat[chatId] ?? {};
		return Object.entries(people).some(
			([id, item]) =>
				id !== senderId &&
				item.expiresAt >= Date.now() &&
				item.activity === "recording",
		);
	});
	const connection = useChatStore((state) => state.connectionState);
	const sync = useChatStore((state) => state.syncState[chatId]);
	const typers = useTypers(chatId, senderId);
	const peer = usePeerPresence(peerUserId);
	const status = describePresence(peer, new Date(now));

	const [label, live] =
		connection !== "connected"
			? ["Reconnecting…", false]
			: sync === "retrying"
				? ["Connection restored. Retrying sync…", false]
				: typers.length
					? [`${typers.join(", ")} typing…`, true]
					: recording
						? ["Recording a voice message…", true]
						: status
							? [status.label, status.live]
							: ["", false];
	return (
		<View style={{ height: 16 }} accessibilityLiveRegion="polite">
			{/* Keyed by label so each status change crossfades instead of snapping. */}
			<Animated.View
				key={label}
				entering={FadeIn.duration(180)}
				exiting={FadeOut.duration(120)}
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					flexDirection: "row",
					alignItems: "center",
					gap: 5,
				}}
			>
				{live && (
					<View
						style={{
							width: 8,
							height: 8,
							borderRadius: 4,
							backgroundColor: "#18A475",
						}}
					/>
				)}
				<Text
					variant="caption"
					className="shrink leading-4"
					tone={live ? "default" : "muted"}
					numberOfLines={1}
				>
					{label}
				</Text>
			</Animated.View>
		</View>
	);
}
