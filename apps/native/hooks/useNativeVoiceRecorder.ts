import { voiceShape } from "@wave/db/schemas/voice";
import { startBrowserVoiceRecording, type VoiceRecording } from "@wave/state";
import {
	RecordingPresets,
	setAudioModeAsync,
	useAudioRecorder,
} from "expo-audio";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import type { PickedMedia } from "@/lib/chat-media";
import { ensureMicrophonePermission } from "@/lib/microphone-permission";

export function useNativeVoiceRecorder() {
	const recorder = useAudioRecorder({
		...RecordingPresets.HIGH_QUALITY,
		numberOfChannels: 1,
		isMeteringEnabled: true,
		bitRate: 64_000,
	});
	return async (): Promise<VoiceRecording<PickedMedia>> => {
		if (Platform.OS === "web") {
			const browser = await startBrowserVoiceRecording();
			return {
				cancel: browser.cancel,
				pause: browser.pause,
				resume: browser.resume,
				getLevel: browser.getLevel,
				stop: async () => {
					const file = await browser.stop();
					return {
						uri: "",
						name: file.name,
						type: "audio/wav",
						kind: "audio",
						voice: file.voice,
						file,
					};
				},
			};
		}

		const { granted } = await ensureMicrophonePermission();
		if (!granted)
			throw new Error(
				"Allow microphone access in Settings to record a voice message.",
			);
		// Android prepares its MediaRecorder directly. Only iOS needs a session switch.
		const resetAudioMode = () =>
			Platform.OS === "ios"
				? setAudioModeAsync({ allowsRecording: false }).catch(() => {})
				: undefined;
		if (Platform.OS === "ios")
			await setAudioModeAsync({
				allowsRecording: true,
				playsInSilentMode: true,
			});
		try {
			await recorder.prepareToRecordAsync();
			recorder.record();
		} catch (error) {
			await resetAudioMode();
			throw error;
		}
		const samples: number[] = [];
		let started = performance.now();
		let elapsed = 0;
		let paused = false;
		const stop = async () => {
			try {
				await recorder.stop();
				return recorder.uri;
			} finally {
				await resetAudioMode();
			}
		};
		return {
			pause: () => {
				recorder.pause();
				elapsed += performance.now() - started;
				paused = true;
			},
			resume: () => {
				recorder.record();
				started = performance.now();
				paused = false;
			},
			getLevel: () => {
				const db = recorder.getStatus().metering ?? -160;
				const level = Number.isFinite(db)
					? Math.max(0, Math.min(1, 10 ** (db / 20)))
					: 0;
				samples.push(level);
				return level;
			},
			stop: async () => {
				const duration =
					recorder.getStatus().durationMillis ||
					elapsed + (paused ? 0 : performance.now() - started);
				const uri = await stop();
				if (!uri || !new File(uri).size)
					throw new Error("Could not capture audio. Try recording again.");
				return {
					uri,
					name: "Voice message.m4a",
					voice: voiceShape(samples, duration),
					type: "audio/mp4",
					kind: "audio",
				};
			},
			cancel: async () => {
				const uri = await stop();
				if (uri) {
					try {
						new File(uri).delete();
					} catch {}
				}
			},
		};
	};
}
