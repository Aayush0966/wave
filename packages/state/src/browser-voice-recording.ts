import { type VoiceShape, voiceShape } from "@wave/db/schemas/voice";
import type { VoiceRecording } from "./hooks/useVoiceRecording";

// A mono PCM WAV plays in browsers and native players regardless of the
// container the browser's MediaRecorder produces.
async function toVoiceFile(blob: Blob) {
	const sampleRate = 16_000;
	const decoder = new OfflineAudioContext(1, 1, sampleRate);
	const audio = await decoder.decodeAudioData(await blob.arrayBuffer());
	const samples = audio.getChannelData(0);
	const bytes = new ArrayBuffer(44 + samples.length * 2);
	const wav = new DataView(bytes);
	wav.setUint32(0, 0x52494646); // RIFF
	wav.setUint32(4, bytes.byteLength - 8, true);
	wav.setUint32(8, 0x57415645); // WAVE
	wav.setUint32(12, 0x666d7420); // fmt
	wav.setUint32(16, 16, true);
	wav.setUint16(20, 1, true); // PCM
	wav.setUint16(22, 1, true); // Mono
	wav.setUint32(24, audio.sampleRate, true);
	wav.setUint32(28, audio.sampleRate * 2, true);
	wav.setUint16(32, 2, true);
	wav.setUint16(34, 16, true);
	wav.setUint32(36, 0x64617461); // data
	wav.setUint32(40, samples.length * 2, true);
	samples.forEach((sample, index) => {
		wav.setInt16(
			44 + index * 2,
			Math.max(-1, Math.min(1, sample)) * 32767,
			true,
		);
	});
	return Object.assign(
		new File([bytes], "Voice message.wav", { type: "audio/wav" }),
		{ voice: voiceShape(samples, audio.duration * 1000) },
	);
}

export async function startBrowserVoiceRecording(): Promise<
	VoiceRecording<File & { voice: VoiceShape }>
> {
	if (
		!navigator.mediaDevices?.getUserMedia ||
		typeof MediaRecorder === "undefined"
	)
		throw new Error("Voice recording is unavailable in this browser.");
	const stream = await navigator.mediaDevices
		.getUserMedia({ audio: { channelCount: 1 } })
		.catch(() => {
			throw new Error("Allow microphone access to record a voice message.");
		});
	let meter: AudioContext | undefined;
	let analyser: AnalyserNode | undefined;
	const frames = new Float32Array(256);
	const release = () => {
		if (meter && meter.state !== "closed") void meter.close().catch(() => {});
		meter = undefined;
		for (const track of stream.getTracks()) track.stop();
	};
	const chunks: Blob[] = [];
	try {
		const recorder = new MediaRecorder(stream);
		let failed = false;
		const result = new Promise<Blob>((resolve) => {
			recorder.addEventListener("dataavailable", (event) => {
				if (event.data.size) chunks.push(event.data);
			});
			recorder.addEventListener(
				"error",
				() => {
					failed = true;
					release();
					resolve(new Blob());
				},
				{ once: true },
			);
			recorder.addEventListener(
				"stop",
				() => {
					release();
					resolve(new Blob(chunks, { type: recorder.mimeType }));
				},
				{ once: true },
			);
		});
		recorder.start();
		try {
			meter = new AudioContext();
			analyser = meter.createAnalyser();
			analyser.fftSize = frames.length;
			meter.createMediaStreamSource(stream).connect(analyser);
			void meter.resume().catch(() => {});
		} catch {
			/* Recording still works without a live meter. */
		}
		return {
			pause: () => recorder.pause(),
			resume: () => recorder.resume(),
			getLevel: () => {
				analyser?.getFloatTimeDomainData(frames);
				let peak = 0;
				for (const level of frames) peak = Math.max(peak, Math.abs(level));
				return peak;
			},
			stop: async () => {
				if (recorder.state !== "inactive") recorder.stop();
				const blob = await result;
				if (failed || !blob.size)
					throw new Error("Could not capture audio. Try recording again.");
				return toVoiceFile(blob);
			},
			cancel: async () => {
				if (recorder.state !== "inactive") recorder.stop();
				release();
			},
		};
	} catch {
		release();
		throw new Error("Could not start recording. Try again.");
	}
}
