import Ionicons from "@expo/vector-icons/Ionicons";
import { callTime } from "@wave/db/schemas/call.schemas";
import { useAudioPlayer } from "expo-audio";
import { lazy, Suspense, useEffect, useState } from "react";
import { Modal, StyleSheet, Vibration, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import type { IconName } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useNow } from "@/hooks/useNow";
import { type CallAudioRoute, listCallAudioRoutes } from "@/lib/call-audio";
import {
	acceptCall,
	changeCallAudioRoute,
	changeCallCamera,
	endCall,
	toggleCallMute,
} from "@/lib/call-client";
import { useCallStore } from "@/lib/call-store";
import { useTheme } from "@/lib/theme";

const ringtone = require("../../assets/audio/voice-call-ringtone.mp3");
const RTCView = lazy(async () => {
	const { RTCView: NativeVideoView } = await import("react-native-webrtc");
	// Fabric treats RTCView as a host view, so the lazy type must be a wrapper component.
	return {
		default: function CallVideoView(
			props: React.ComponentProps<typeof NativeVideoView>,
		) {
			return <NativeVideoView {...props} />;
		},
	};
});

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

function AudioRoutes({
	visible,
	speaker,
	close,
}: {
	visible: boolean;
	speaker: boolean;
	close: () => void;
}) {
	const { colors } = useTheme();
	const [routes, setRoutes] = useState<CallAudioRoute[]>([]);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (!visible) return;
		let active = true;
		const refresh = async () => {
			try {
				const next = await listCallAudioRoutes(speaker);
				if (active) {
					setRoutes(next);
					setFailed(false);
				}
			} catch {
				if (active) {
					setRoutes([]);
					setFailed(true);
				}
			}
		};
		void refresh();
		const timer = setInterval(refresh, 900);
		return () => {
			active = false;
			clearInterval(timer);
		};
	}, [speaker, visible]);

	const icons: Record<CallAudioRoute["kind"], IconName> = {
		phone: "phone-portrait-outline",
		speaker: "volume-high-outline",
		bluetooth: "bluetooth",
		headset: "headset-outline",
	};
	return (
		<GestureHandlerRootView
			style={StyleSheet.absoluteFill}
			pointerEvents="box-none"
		>
			<Sheet visible={visible} onClose={close} title="Call audio" inline>
				<Text variant="caption" tone="muted" className="mb-3">
					Choose where to hear the call. A headset also uses its microphone.
				</Text>
				<View className="overflow-hidden rounded-xl bg-raised">
					{routes.map((route) => (
						<PressableScale
							key={route.id}
							accessibilityRole="radio"
							accessibilityState={{ checked: route.selected }}
							onPress={() => {
								close();
								void changeCallAudioRoute(route);
							}}
							className="flex-row items-center gap-3 px-4 py-3.5"
						>
							<Ionicons
								name={icons[route.kind]}
								size={21}
								color={colors.foreground}
							/>
							<Text className="flex-1" numberOfLines={2}>
								{route.name}
							</Text>
							{route.selected && (
								<Ionicons name="checkmark" size={21} color={colors.accentInk} />
							)}
						</PressableScale>
					))}
					{routes.length === 0 && (
						<Text variant="caption" tone="muted" className="p-4">
							{failed
								? "Couldn’t load audio devices."
								: "Finding audio devices…"}
						</Text>
					)}
				</View>
			</Sheet>
		</GestureHandlerRootView>
	);
}

export default function CallOverlay() {
	const call = useCallStore((store) => store.current);
	if (!call || call.status === "ended") return null;
	return <ActiveCallOverlay key={call.callId} call={call} />;
}

function ActiveCallOverlay({
	call,
}: {
	call: NonNullable<ReturnType<typeof useCallStore.getState>["current"]>;
}) {
	const [audioOpen, setAudioOpen] = useState(false);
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
			onRequestClose={() =>
				audioOpen ? setAudioOpen(false) : endCall(incoming)
			}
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
								onPress={() => void toggleCallMute()}
							/>
							<CallControl
								icon="volume-medium-outline"
								label="Audio"
								compact={!!video}
								onPress={() => setAudioOpen(true)}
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
			{active && (
				<AudioRoutes
					visible={audioOpen}
					speaker={call.speaker}
					close={() => setAudioOpen(false)}
				/>
			)}
		</Modal>
	);
}
