import Ionicons from "@expo/vector-icons/Ionicons";
import { callTime } from "@wave/db/schemas/call.schemas";
import { useAudioPlayer } from "expo-audio";
import { lazy, Suspense, useEffect } from "react";
import { Modal, StyleSheet, Vibration, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import type { IconName } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import {
	acceptCall,
	changeCallCamera,
	endCall,
	toggleCallAudio,
} from "@/lib/call-client";
import { useCallStore } from "@/lib/call-store";
import { useTheme } from "@/lib/theme";

const ringtone = require("../../assets/audio/voice-call-ringtone.mp3");
const RTCView = lazy(async () => ({
	default: (await import("react-native-webrtc")).RTCView,
}));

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

function Duration({
	startedAt,
	compact,
}: {
	startedAt: number;
	compact: boolean;
}) {
	const now = useNow(1_000);
	return (
		<Text
			variant={compact ? "caption" : "heading"}
			style={{ fontVariant: ["tabular-nums"] }}
		>
			{callTime(Math.max(0, Math.floor((now - startedAt) / 1_000)))}
		</Text>
	);
}

function CallControl({
	icon,
	label,
	tone = "neutral",
	selected,
	compact,
	disabled,
	onPress,
}: {
	icon: IconName;
	label: string;
	tone?: "neutral" | "accept" | "end";
	selected?: boolean;
	compact?: boolean;
	disabled?: boolean;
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
			accessibilityState={{ selected, disabled }}
			disabled={disabled}
			onPress={onPress}
			style={{
				alignItems: "center",
				gap: 8,
				width: compact ? 54 : 76,
				opacity: disabled ? 0.45 : 1,
			}}
		>
			<View
				className={`${compact ? "h-12 w-12" : "h-16 w-16"} items-center justify-center rounded-full`}
				style={{ backgroundColor }}
			>
				<Ionicons
					name={icon}
					size={compact ? 21 : 25}
					color={color}
					style={
						tone === "end" ? { transform: [{ rotate: "135deg" }] } : undefined
					}
				/>
			</View>
			<Text variant={compact ? "caption" : "label"} className="text-center">
				{label}
			</Text>
		</PressableScale>
	);
}

export default function CallOverlay() {
	const call = useCallStore((store) => store.current);
	if (!call || call.status === "ended") return null;
	const incoming = call.direction === "in" && call.status === "ringing";
	const active = call.status === "active";
	const video = call.status === "ringing" ? null : call.video;
	const status = incoming
		? `Incoming ${call.kind} call`
		: call.status === "connecting"
			? "Connecting…"
			: call.kind === "video"
				? "Starting video call…"
				: "Calling…";
	const endLabel = incoming
		? "Decline"
		: call.status === "ringing"
			? "Cancel"
			: "End call";
	return (
		<Modal
			visible
			animationType="fade"
			onRequestClose={() => endCall(incoming)}
		>
			<SafeAreaView className="flex-1 bg-background">
				{incoming && <IncomingRinger />}
				<View
					className={
						video
							? "flex-1 items-center gap-2 px-4 pt-3"
							: "flex-1 items-center justify-center gap-4 px-6"
					}
				>
					{!video && (
						<Avatar name={call.peer.name} image={call.peer.image} size="xl" />
					)}
					<Text
						variant={video ? "heading" : "display"}
						className="text-center"
						accessibilityRole="header"
						numberOfLines={video ? 1 : undefined}
					>
						{call.peer.name}
					</Text>
					{active && call.startedAt !== null ? (
						<Duration startedAt={call.startedAt} compact={!!video} />
					) : (
						<Text
							variant={video ? "caption" : "heading"}
							tone="muted"
							accessibilityLiveRegion="polite"
						>
							{status}
						</Text>
					)}
					{video && (
						<View className="w-full flex-1 items-center justify-center overflow-hidden rounded-3xl bg-black">
							<Suspense fallback={null}>
								{video.remoteUrl ? (
									<RTCView
										streamURL={video.remoteUrl}
										objectFit="contain"
										style={StyleSheet.absoluteFill}
									/>
								) : (
									<Avatar
										name={call.peer.name}
										image={call.peer.image}
										size="xl"
									/>
								)}
								<View className="absolute right-3 bottom-3 h-32 w-24 items-center justify-center overflow-hidden rounded-xl bg-neutral-900">
									{video.cameraEnabled && video.localUrl ? (
										<RTCView
											streamURL={video.localUrl}
											objectFit="cover"
											mirror={video.facing === "user"}
											zOrder={1}
											style={StyleSheet.absoluteFill}
										/>
									) : (
										<Ionicons
											name="videocam-off-outline"
											size={24}
											color="#FFF"
										/>
									)}
								</View>
							</Suspense>
						</View>
					)}
				</View>
				<View
					className={
						video
							? "flex-row justify-center gap-2 px-2 pt-5 pb-4"
							: "flex-row justify-center gap-5 px-4 pt-6 pb-12"
					}
				>
					{active && (
						<>
							<CallControl
								icon={call.muted ? "mic-off" : "mic-outline"}
								label={call.muted ? "Unmute" : "Mute"}
								selected={call.muted}
								compact={!!video}
								onPress={() => void toggleCallAudio("muted")}
							/>
							<CallControl
								icon={call.speaker ? "volume-high" : "volume-medium-outline"}
								label="Speaker"
								selected={call.speaker}
								compact={!!video}
								onPress={() => void toggleCallAudio("speaker")}
							/>
						</>
					)}
					{active && video && (
						<>
							<CallControl
								icon={
									video.cameraEnabled
										? "videocam-outline"
										: "videocam-off-outline"
								}
								label={video.cameraEnabled ? "Camera off" : "Camera on"}
								selected={!video.cameraEnabled}
								compact
								onPress={() => void changeCallCamera("enabled")}
							/>
							<CallControl
								icon="camera-reverse-outline"
								label="Flip"
								compact
								disabled={!video.cameraEnabled}
								onPress={() => void changeCallCamera("facing")}
							/>
						</>
					)}
					<CallControl
						icon="call"
						tone="end"
						label={endLabel}
						compact={!!video}
						onPress={() => endCall(incoming)}
					/>
					{incoming && (
						<CallControl
							icon={call.kind === "video" ? "videocam" : "call"}
							tone="accept"
							label="Accept"
							onPress={() => void acceptCall()}
						/>
					)}
				</View>
			</SafeAreaView>
		</Modal>
	);
}
