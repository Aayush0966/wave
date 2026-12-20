import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceRecording<T> = {
	pause?: () => void;
	resume?: () => void;
	getLevel?: () => number;
	stop: () => Promise<T>;
	cancel: () => Promise<void>;
};

const MAX_RECORDING_MS = 2 * 60 * 1000;

type Attempt<T> = {
	recorder?: VoiceRecording<T>;
	elapsed: number;
	started?: number;
	timer?: ReturnType<typeof setTimeout>;
	cancelled?: boolean;
};

export function useVoiceRecording<T>(
	startRecording: () => Promise<VoiceRecording<T>>,
	onRecorded: (result: T) => void,
	onError: (message: string) => void,
) {
	const [state, setState] = useState<
		"idle" | "starting" | "recording" | "paused" | "stopping"
	>("idle");
	const [meter, setMeter] = useState({ seconds: 0, levels: [] as number[] });
	useEffect(() => {
		if (state !== "recording") return;
		const timer = setInterval(() => {
			const current = attempt.current;
			if (!current?.recorder || current.started === undefined) return;
			const recorder = current.recorder;
			const seconds =
				(current.elapsed + performance.now() - current.started) / 1000;
			const peak = recorder.getLevel?.() ?? 0;
			setMeter((previous) => ({
				seconds,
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

	const stop = async (
		deliver: (result: T) => void | Promise<void> = onRecorded,
	) => {
		const current = attempt.current;
		if (!current?.recorder) return;
		clearTimeout(current.timer);
		const recorder = current.recorder;
		current.recorder = undefined;
		setState("stopping");
		try {
			const result = await recorder.stop();
			if (attempt.current === current && !current.cancelled)
				await deliver(result);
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

	const armTimer = (current: Attempt<T>) => {
		current.started = performance.now();
		current.timer = setTimeout(
			() => {
				if (attempt.current === current && current.started !== undefined)
					void stop();
			},
			Math.max(0, MAX_RECORDING_MS - current.elapsed),
		);
	};

	const togglePause = () => {
		const current = attempt.current;
		if (!current?.recorder?.pause || !current.recorder.resume) return;
		try {
			if (current.started !== undefined) {
				current.recorder.pause();
				clearTimeout(current.timer);
				current.elapsed += performance.now() - current.started;
				current.started = undefined;
				setMeter((previous) => ({
					...previous,
					seconds: current.elapsed / 1000,
				}));
				setState("paused");
			} else {
				current.recorder.resume();
				armTimer(current);
				setState("recording");
			}
		} catch {
			onError("Couldn’t change recording. Try again.");
		}
	};

	const start = async () => {
		if (attempt.current) return;
		const current: Attempt<T> = { elapsed: 0 };
		setMeter({ seconds: 0, levels: [] });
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
			armTimer(current);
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
		togglePause,
		stop,
		cancel,
	};
}
