"use client";
import { VOICE_BARS, voiceTime } from "@wave/db/schemas/voice";
import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

const baseline = Array<number>(VOICE_BARS).fill(0);
let playing: HTMLAudioElement | null = null;
export function pausePlayingVoice() {
	playing?.pause();
}
export function WaveBars({
	levels,
	progress = 0,
	animated = false,
}: {
	levels?: number[];
	progress?: number;
	animated?: boolean;
}) {
	const bars =
		levels?.length === VOICE_BARS
			? levels
			: [...baseline, ...(levels ?? [])].slice(-VOICE_BARS);
	return (
		<span
			aria-hidden="true"
			className="flex h-8 w-full items-center justify-between"
		>
			{bars.map((level, i) => (
				<span
					key={i}
					className={`w-[3px] rounded-full bg-current transition-[height,opacity] duration-200 ${animated ? "animate-bar" : ""}`}
					style={{
						height: 3 + (25 * level) / 100,
						opacity: i < progress * VOICE_BARS ? 1 : 0.42,
						animationDelay: animated ? `${(i % 7) * -130}ms` : undefined,
					}}
				/>
			))}
		</span>
	);
}
export default function VoicePlayer({
	src,
	waveform,
	durationMs,
}: {
	src: string;
	waveform?: number[];
	durationMs?: number | null;
}) {
	const audio = useRef<HTMLAudioElement>(null);
	const [active, setActive] = useState(false);
	const [elapsed, setElapsed] = useState(0);
	const [duration, setDuration] = useState((durationMs ?? 0) / 1000);
	const [loading, setLoading] = useState(false);
	const initialSeek = useRef<number | null>(null);
	const play = () => {
		const node = audio.current;
		if (node)
			void node.play().catch(() => {
				setLoading(false);
				toast.error("Could not play this voice message.");
			});
	};
	const seek = (ratio: number) => {
		const node = audio.current;
		if (!node) return;
		if (node.duration > 0 && Number.isFinite(node.duration))
			node.currentTime = ratio * node.duration;
		else {
			initialSeek.current = ratio;
			play();
		}
	};
	return (
		<div className="flex w-56 max-w-full items-center gap-3">
			<audio
				ref={audio}
				src={src}
				preload="none"
				onLoadedMetadata={(e) => {
					const node = e.currentTarget;
					setDuration(node.duration);
					if (initialSeek.current !== null && Number.isFinite(node.duration)) {
						node.currentTime = initialSeek.current * node.duration;
						initialSeek.current = null;
					}
				}}
				onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)}
				onWaiting={() => setLoading(true)}
				onPlaying={() => setLoading(false)}
				onPlay={(e) => {
					if (playing !== e.currentTarget) pausePlayingVoice();
					playing = e.currentTarget;
					setActive(true);
				}}
				onPause={() => {
					setActive(false);
					setLoading(false);
					if (playing === audio.current) playing = null;
				}}
				onEnded={() => {
					setActive(false);
					setElapsed(0);
					if (playing === audio.current) playing = null;
				}}
			>
				<track kind="captions" />
			</audio>
			<button
				type="button"
				aria-label={active ? "Pause voice message" : "Play voice message"}
				onClick={() => (active ? audio.current?.pause() : play())}
				className="flex size-10 shrink-0 items-center justify-center rounded-full bg-current/15 transition-transform hover:scale-110 active:scale-90"
			>
				{active ? <Pause size={17} /> : <Play size={17} />}
			</button>
			<div className="min-w-0 flex-1">
				<div className="relative rounded focus-within:outline">
					<WaveBars
						levels={waveform}
						progress={duration ? elapsed / duration : 0}
						animated={active}
					/>
					<input
						type="range"
						min={0}
						max={100}
						value={
							duration
								? Math.min(100, Math.round((100 * elapsed) / duration))
								: 0
						}
						aria-label="Voice message position"
						aria-valuetext={voiceTime(elapsed)}
						onChange={(e) => seek(Number(e.target.value) / 100)}
						className="absolute inset-0 w-full cursor-pointer opacity-0"
					/>
				</div>
				<span className="text-xs tabular-nums opacity-80">
					{loading
						? "Loading…"
						: elapsed > 0
							? `${voiceTime(elapsed)} / ${voiceTime(duration)}`
							: duration
								? voiceTime(duration)
								: "Voice message"}
				</span>
			</div>
		</div>
	);
}
