import Ionicons from "@expo/vector-icons/Ionicons";
import { VOICE_BARS, voiceTime } from "@wave/db/schemas/voice";
import {
	type AudioPlayer,
	type AudioSource,
	setAudioModeAsync,
	useAudioPlayer,
	useAudioPlayerStatus,
} from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";

const baseline = Array<number>(VOICE_BARS).fill(0);
let playing: AudioPlayer | undefined;
export function pausePlayingVoice() {
	playing?.pause();
	playing = undefined;
}

export function WaveBars({
	levels = baseline,
	progress = 0,
	color,
}: {
	levels?: number[];
	progress?: number;
	color: string;
}) {
	const bars =
		levels.length === VOICE_BARS
			? levels
			: [...baseline, ...levels].slice(-VOICE_BARS);
	return (
		<View
			pointerEvents="none"
			accessible={false}
			className="h-8 flex-row items-center justify-between"
		>
			{bars.map((level, i) => (
				<View
					key={i}
					style={{
						width: 2.5,
						borderRadius: 2,
						height: 3 + (25 * level) / 100,
						backgroundColor: color,
						opacity: i < progress * VOICE_BARS ? 1 : 0.44,
					}}
				/>
			))}
		</View>
	);
}
type Props = {
	source: AudioSource;
	foreground?: string;
	waveform?: number[];
	durationMs?: number | null;
};

function Controls({
	foreground,
	waveform,
	active,
	loading,
	duration,
	elapsed,
	toggle,
	seek,
}: Omit<Props, "source" | "durationMs"> & {
	active?: boolean;
	loading?: boolean;
	duration: number;
	elapsed: number;
	toggle: () => void;
	seek: (ratio: number) => void;
}) {
	const { colors, dark, landscape } = useTheme();
	const ink = foreground ?? colors.foreground;
	const width = useRef(1);
	const progress = duration ? Math.min(1, elapsed / duration) : 0;
	return (
		<View className="min-h-12 flex-row items-center gap-2.5 px-1">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={
					active ? "Pause voice message" : "Play voice message"
				}
				accessibilityState={{ busy: loading }}
				onPress={toggle}
				className="h-11 w-11 items-center justify-center rounded-full"
				style={{
					backgroundColor:
						landscape && ink === colors.foreground
							? dark
								? "#FFFFFF20"
								: colors.accentSoft
							: "#00000014",
				}}
			>
				<Ionicons name={active ? "pause" : "play"} size={19} color={ink} />
			</Pressable>
			<View
				style={{
					flexDirection: landscape ? "row" : "column",
					alignItems: landscape ? "center" : "stretch",
					gap: landscape ? 10 : 0,
					flexShrink: 1,
				}}
			>
				<View style={{ width: 132, flexShrink: 1, minWidth: 84 }}>
					<Pressable
						accessibilityRole="adjustable"
						accessibilityLabel="Voice message position"
						accessibilityValue={{
							min: 0,
							max: 100,
							now: Math.round(progress * 100),
							text: voiceTime(elapsed),
						}}
						accessibilityActions={[
							{ name: "increment" },
							{ name: "decrement" },
						]}
						onAccessibilityAction={(e) =>
							seek(
								Math.min(
									1,
									Math.max(
										0,
										progress +
											(e.nativeEvent.actionName === "increment" ? 0.1 : -0.1),
									),
								),
							)
						}
						onLayout={(e) => {
							width.current = e.nativeEvent.layout.width;
						}}
						onPress={(e) =>
							seek(
								Math.max(
									0,
									Math.min(0.999, e.nativeEvent.locationX / width.current),
								),
							)
						}
						hitSlop={{ top: 4, bottom: 4 }}
					>
						<WaveBars levels={waveform} progress={progress} color={ink} />
					</Pressable>
				</View>
				<Text
					variant="meta"
					style={{
						color: ink,
						opacity: 0.9,
						fontVariant: ["tabular-nums"],
						maxWidth: landscape ? 76 : undefined,
					}}
				>
					{loading
						? "Loading…"
						: elapsed > 0
							? `${voiceTime(elapsed)} / ${voiceTime(duration)}`
							: duration > 0
								? voiceTime(duration)
								: "Voice message"}
				</Text>
			</View>
		</View>
	);
}

function LoadedPlayer({
	initialPosition,
	onError,
	...props
}: Props & { initialPosition: number; onError: () => void }) {
	const player = useAudioPlayer(props.source);
	const status = useAudioPlayerStatus(player);
	const [loading, setLoading] = useState(true);
	const requested = useRef(true);
	const position = useRef(initialPosition);
	const reportError = useRef(onError);
	reportError.current = onError;
	useEffect(() => {
		if (status.error) reportError.current();
	}, [status.error]);
	useEffect(() => {
		if (!status.isLoaded || !requested.current) return;
		requested.current = false;
		setLoading(false);
		pausePlayingVoice();
		playing = player;
		if (position.current > 0)
			void player
				.seekTo(position.current * player.duration)
				.then(() => {
					if (playing === player) player.play();
				})
				.catch(() => reportError.current());
		else player.play();
	}, [player, status.isLoaded]);
	useEffect(
		() => () => {
			if (playing === player) playing = undefined;
		},
		[player],
	);
	const duration = status.duration || (props.durationMs ?? 0) / 1000;
	const play = async () => {
		pausePlayingVoice();
		playing = player;
		if (status.didJustFinish || player.currentTime >= player.duration)
			await player.seekTo(0);
		if (playing === player) player.play();
	};
	return (
		<Controls
			{...props}
			duration={duration}
			elapsed={status.currentTime}
			active={status.playing || loading}
			loading={loading}
			toggle={() => {
				if (loading || status.playing) {
					requested.current = false;
					setLoading(false);
					player.pause();
					if (playing === player) playing = undefined;
				} else if (status.isLoaded) void play().catch(onError);
				else {
					requested.current = true;
					setLoading(true);
				}
			}}
			seek={(ratio) => {
				position.current = ratio;
				if (status.isLoaded)
					void player.seekTo(ratio * duration).catch(onError);
			}}
		/>
	);
}

export default function VoicePlayer(props: Props) {
	const [position, setPosition] = useState<number | null>(null);
	const onError = () => {
		setPosition(null);
		toast.error("Could not play this voice message.");
	};
	const open = (ratio: number) => {
		void setAudioModeAsync({ playsInSilentMode: true })
			.then(() => setPosition(ratio))
			.catch(onError);
	};
	return position !== null ? (
		<LoadedPlayer {...props} initialPosition={position} onError={onError} />
	) : (
		<Controls
			{...props}
			duration={(props.durationMs ?? 0) / 1000}
			elapsed={0}
			toggle={() => open(0)}
			seek={open}
		/>
	);
}
