export const VOICE_BARS = 32;
export type VoiceShape = { durationMs: number; waveform: number[] };

export function voiceShape(
	samples: ArrayLike<number>,
	durationMs: number,
): VoiceShape {
	const waveform = Array.from({ length: VOICE_BARS }, (_, i) => {
		const from = Math.floor((i * samples.length) / VOICE_BARS);
		const end = Math.max(
			from + 1,
			Math.floor(((i + 1) * samples.length) / VOICE_BARS),
		);
		let peak = 0;
		for (let j = from; j < end; j++) {
			const sample = samples[j] ?? 0;
			if (Number.isFinite(sample)) peak = Math.max(peak, Math.abs(sample));
		}
		return Math.round(100 * Math.sqrt(Math.min(1, peak)));
	});
	return {
		durationMs: Number.isFinite(durationMs)
			? Math.max(1, Math.round(durationMs))
			: 1,
		waveform,
	};
}
export function voiceTime(seconds: number) {
	const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
