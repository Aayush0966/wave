import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceRecording<T> = {
	getLevel?: () => number;
	stop: () => Promise<T>;
	cancel: () => Promise<void>;
};

const MAX_RECORDING_MS = 2 * 60 * 1000;

type Attempt<T> = {
	recorder?: VoiceRecording<T>;
	timer?: ReturnType<typeof setTimeout>;
	cancelled?: boolean;
};

export function useVoiceRecording<T>(
	startRecording: () => Promise<VoiceRecording<T>>,
	onRecorded: (result: T) => void,
	onError: (message: string) => void,
) {
	const [state, setState] = useState<
		"idle" | "starting" | "recording" | "stopping"
	>("idle");
	const [meter, setMeter] = useState({ seconds: 0, levels: [] as number[] });
	useEffect(() => {
		if (state !== "recording") return;
		const started = Date.now();
		setMeter({ seconds: 0, levels: [] });
		const timer = setInterval(() => {
			const recorder = attempt.current?.recorder;
			if (!recorder) return;
			const peak = recorder.getLevel?.() ?? 0;
			setMeter((previous) => ({
				seconds: (Date.now() - started) / 1000,
				levels: [
					...previous.levels.slice(-31),
					Math.round(100 * Math.sqrt(Math.max(0, Math.min(1, peak)))),
				],
			}));
		}, 100);
		return () => clearInterval(timer);
	}, [state]);
	const attempt = useRef<Attempt<T> | null>(null);
	const cancel = useCallback(() => {
		const current = attempt.current;
		if (!current || current.cancelled) return;
		current.cancelled = true;
		clearTimeout(current.timer);
		const recorder = current.recorder;
		if (!recorder) return;
		current.recorder = undefined;
		setState("stopping");
		void recorder
			.cancel()
			.catch(() => {})
			.finally(() => {
				if (attempt.current === current) {
					attempt.current = null;
					setState("idle");
				}
			});
	}, []);
	useEffect(() => cancel, [cancel]);

	const stop = async () => {
		const current = attempt.current;
		if (!current?.recorder) return;
		clearTimeout(current.timer);
		const recorder = current.recorder;
		current.recorder = undefined;
		setState("stopping");
		try {
			const result = await recorder.stop();
			if (attempt.current === current && !current.cancelled) onRecorded(result);
		} catch (error) {
			if (attempt.current === current && !current.cancelled)
				onError(
					error instanceof Error
						? error.message
						: "Could not finish recording.",
				);
		} finally {
			if (attempt.current === current) {
				attempt.current = null;
				setState("idle");
			}
		}
	};

	const start = async () => {
		if (attempt.current) return;
		const current: Attempt<T> = {};
		attempt.current = current;
		setState("starting");
		try {
			const recorder = await startRecording();
			if (current.cancelled) {
				await recorder.cancel();
				attempt.current = null;
				setState("idle");
				return;
			}
			current.recorder = recorder;
			current.timer = setTimeout(() => void stop(), MAX_RECORDING_MS);
			setState("recording");
		} catch (error) {
			if (attempt.current !== current) return;
			attempt.current = null;
			setState("idle");
			if (!current.cancelled)
				onError(
					error instanceof Error ? error.message : "Could not start recording.",
				);
		}
	};

	return {
		meter,
		state,
		start,
		stop,
		cancel,
	};
}
