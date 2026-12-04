import Ionicons from "@expo/vector-icons/Ionicons";
import { callTime } from "@wave/db/schemas/call.schemas";
import { useAudioPlayer } from "expo-audio";
import { useEffect } from "react";
import { Modal, Vibration, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import type { IconName } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import {
	acceptVoiceCall,
	endVoiceCall,
	toggleCallAudio,
} from "@/lib/call-client";
import { useCallStore } from "@/lib/call-store";
import { useTheme } from "@/lib/theme";

const ringtone = require("../../assets/audio/voice-call-ringtone.mp3");

function IncomingRinger() {
	const audio = useAudioPlayer(ringtone);
	useEffect(() => {
		audio.loop = true;
		audio.play();
		Vibration.vibrate([0, 600, 1650], true);
		return () => {
			Vibration.cancel();
			audio.pause();
		};
	}, [audio]);
	return null;
}

function Duration({ startedAt }: { startedAt: number }) {
	const now = useNow(1_000);
	return (
		<Text variant="heading" style={{ fontVariant: ["tabular-nums"] }}>
			{callTime(Math.max(0, Math.floor((now - startedAt) / 1_000)))}
		</Text>
	);
}

function CallControl({
	icon,
	label,
	tone = "neutral",
	selected,
	onPress,
}: {
	icon: IconName;
	label: string;
	tone?: "neutral" | "accept" | "end";
	selected?: boolean;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	const backgroundColor =
		tone === "end"
			? "#B91C1C"
			: tone === "accept"
				? colors.bubbleOwn
				: selected
					? colors.accentSoft
					: colors.raised;
	const color =
		tone === "end"
			? "#FFFFFF"
			: tone === "accept"
				? colors.bubbleOwnForeground
				: selected
					? colors.accentInk
					: colors.foreground;
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ selected }}
			onPress={onPress}
			style={{ alignItems: "center", gap: 8, minWidth: 76 }}
		>
			<View
				className="h-16 w-16 items-center justify-center rounded-full"
				style={{ backgroundColor }}
			>
				<Ionicons
					name={icon}
					size={25}
					color={color}
					style={
						tone === "end" ? { transform: [{ rotate: "135deg" }] } : undefined
					}
				/>
			</View>
			<Text variant="label">{label}</Text>
		</PressableScale>
	);
}

export default function VoiceCallOverlay() {
	const call = useCallStore((store) => store.current);
	if (!call || call.status === "ended") return null;
	const incoming = call.direction === "in" && call.status === "ringing";
	const active = call.status === "active";
	const endLabel = incoming
		? "Decline"
		: call.status === "ringing"
			? "Cancel"
			: "End call";
	return (
		<Modal
			visible
			animationType="fade"
			onRequestClose={() => endVoiceCall(incoming)}
		>
			<SafeAreaView className="flex-1 bg-background">
				{incoming && <IncomingRinger />}
				<View className="flex-1 items-center justify-center gap-4 px-6">
					<Avatar name={call.peer.name} image={call.peer.image} size="xl" />
					<Text
						variant="display"
						className="text-center"
						accessibilityRole="header"
					>
						{call.peer.name}
					</Text>
					{active && call.startedAt !== null ? (
						<Duration startedAt={call.startedAt} />
					) : (
						<Text
							variant="heading"
							tone="muted"
							accessibilityLiveRegion="polite"
						>
							{incoming
								? "Incoming voice call"
								: call.status === "connecting"
									? "Connecting…"
									: "Calling…"}
						</Text>
					)}
				</View>
				<View className="flex-row justify-center gap-5 px-4 pt-6 pb-12">
					{active && (
						<>
							<CallControl
								icon={call.muted ? "mic-off" : "mic-outline"}
								label={call.muted ? "Unmute" : "Mute"}
								selected={call.muted}
								onPress={() => void toggleCallAudio("muted")}
							/>
							<CallControl
								icon={call.speaker ? "volume-high" : "volume-medium-outline"}
								label="Speaker"
								selected={call.speaker}
								onPress={() => void toggleCallAudio("speaker")}
							/>
						</>
					)}
					<CallControl
						icon="call"
						tone="end"
						label={endLabel}
						onPress={() => endVoiceCall(incoming)}
					/>
					{incoming && (
						<CallControl
							icon="call"
							tone="accept"
							label="Accept"
							onPress={() => void acceptVoiceCall()}
						/>
					)}
				</View>
			</SafeAreaView>
		</Modal>
	);
}
