import { formatLastSeen, useChatStore } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { usePeerPresence } from "@/hooks/usePresence";
import { useTypers } from "@/hooks/useTypers";

const clientNames: Record<string, string> = {
	ios: "on iPhone",
	android: "on phone",
	web: "on the web",
};

/** The most specific thing we know: typing, recording, reading, open, away or last seen. */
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
	const online = useChatStore(
		(state) => !!state.presenceByChat[chatId]?.some((id) => id !== senderId),
	);
	const activity = useChatStore((state) => {
		const people = state.activityByChat[chatId] ?? {};
		let recording = false;
		let viewing = false;
		for (const [id, item] of Object.entries(people)) {
			if (id === senderId || item.expiresAt < Date.now()) continue;
			if (item.activity === "recording") recording = true;
			else viewing = true;
		}
		return recording ? "recording" : viewing ? "viewing" : null;
	});
	const connection = useChatStore((state) => state.connectionState);
	const sync = useChatStore((state) => state.syncState[chatId]);
	const typers = useTypers(chatId, senderId);
	const peer = usePeerPresence(peerUserId);
	const state = peer?.state;
	const away = online && state === "background";

	const [label, live] =
		connection !== "connected"
			? ["Reconnecting…", false]
			: sync === "retrying"
				? ["Connection restored. Retrying sync…", false]
				: typers.length
					? [`${typers.join(", ")} typing…`, true]
					: activity === "recording"
						? ["Recording a voice message…", true]
						: activity === "viewing"
							? ["In this chat", true]
							: online && !away
								? [
										peer?.client && clientNames[peer.client]
											? `Online ${clientNames[peer.client]}`
											: "Online",
										true,
									]
								: away
									? ["Away · Wave is in the background", false]
									: peer?.lastSeenAt && !peer.hidden
										? [
												`Last seen ${formatLastSeen(peer.lastSeenAt, new Date(now))}`,
												false,
											]
										: ["Offline", false];
	return (
		<View style={{ height: 16 }} accessibilityLiveRegion="polite">
			{/* Keyed by label so each status change crossfades instead of snapping. */}
			<Animated.View
				key={label}
				entering={FadeIn.duration(180)}
				exiting={FadeOut.duration(120)}
				style={{ position: "absolute", left: 0, right: 0 }}
			>
				<Text variant="meta" tone={live ? "accent" : "muted"} numberOfLines={1}>
					{label}
				</Text>
			</Animated.View>
		</View>
	);
}
