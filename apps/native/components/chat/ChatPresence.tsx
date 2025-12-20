import { useChatStore } from "@wave/state";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "@/components/ui/Text";
import { useTypers } from "@/hooks/useTypers";

export default function ChatPresence({
	chatId,
	senderId,
}: {
	chatId: string;
	senderId: string;
}) {
	const online = useChatStore(
		(state) => !!state.presenceByChat[chatId]?.some((id) => id !== senderId),
	);
	const connection = useChatStore((state) => state.connectionState);
	const sync = useChatStore((state) => state.syncState[chatId]);
	const typers = useTypers(chatId, senderId);
	const label =
		connection !== "connected"
			? "Reconnecting…"
			: sync === "retrying"
				? "Connection restored. Retrying sync…"
				: typers.length
					? `${typers.join(", ")} typing…`
					: online
						? "Online"
						: "Offline";
	return (
		<View style={{ height: 16 }} accessibilityLiveRegion="polite">
			{/* Keyed by label so each status change crossfades instead of snapping. */}
			<Animated.View
				key={label}
				entering={FadeIn.duration(180)}
				exiting={FadeOut.duration(120)}
				style={{ position: "absolute", left: 0, right: 0 }}
			>
				<Text
					variant="meta"
					tone={online || typers.length ? "accent" : "muted"}
					numberOfLines={1}
				>
					{label}
				</Text>
			</Animated.View>
		</View>
	);
}
