"use client";

import { MAX_MEDIA_BYTES } from "@wave/db/schemas/media.schemas";
import { Mic, MicOff, SwitchCamera, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const HOLD_MS = 200;
const CLIP_LIMIT_MS = 60_000;
const controlStyle =
	"grid size-11 place-items-center rounded-full border border-white/25 bg-[#0d0f14]/95 text-white hover:bg-[#242832] active:scale-95 disabled:text-white/55 motion-safe:transition";

function stopStream(stream: MediaStream | null | undefined) {
	for (const track of stream?.getTracks() ?? []) track.stop();
}

export default function WaveCamera({
	onClose,
	onCapture,
}: {
	onClose: () => void;
	onCapture: (file: File) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const preview = useRef<HTMLVideoElement>(null);
	const camera = useRef<MediaStream | null>(null);
	const microphone = useRef<MediaStream | null>(null);
	const recorder = useRef<MediaRecorder | null>(null);
	const gesture = useRef<ReturnType<typeof setTimeout> | null>(null);
	const mediaLimit = useRef<ReturnType<typeof setTimeout> | null>(null);
	const held = useRef(false);
	const open = useRef(false);
	const [facing, setFacing] = useState<"user" | "environment">("environment");
	const [ready, setReady] = useState(false);
	const [sound, setSound] = useState(false);
	const [busy, setBusy] = useState(false);
	const [recording, setRecording] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		open.current = true;
		dialog.current?.showModal();
		return () => {
			open.current = false;
			clearTimeout(gesture.current ?? undefined);
			clearTimeout(mediaLimit.current ?? undefined);
			const current = recorder.current;
			recorder.current = null;
			if (current?.state === "recording") current.stop();
			stopStream(microphone.current);
			microphone.current = null;
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		let stream: MediaStream | undefined;
		if (!navigator.mediaDevices?.getUserMedia) {
			setError(
				"Camera access requires a secure connection and a compatible browser.",
			);
			return;
		}
		void navigator.mediaDevices
			.getUserMedia({
				video: {
					facingMode: { ideal: facing },
					width: { ideal: 1280 },
					height: { ideal: 720 },
				},
				audio: false,
			})
			.then((result) => {
				if (cancelled || !preview.current) {
					stopStream(result);
					return;
				}
				stream = result;
				camera.current = result;
				preview.current.srcObject = result;
			})
			.catch(() => {
				if (!cancelled)
					setError(
						"Camera unavailable. Check your browser permissions and reopen it.",
					);
			});
		return () => {
			cancelled = true;
			camera.current = null;
			stopStream(stream);
		};
	}, [facing]);

	const takePhoto = () => {
		const video = preview.current;
		if (busy || !video?.videoWidth || !video.videoHeight) return;
		setBusy(true);
		setError("");
		const canvas = document.createElement("canvas");
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		const context = canvas.getContext("2d");
		if (context) {
			if (facing === "user") {
				context.translate(canvas.width, 0);
				context.scale(-1, 1);
			}
			context.drawImage(video, 0, 0);
			canvas.toBlob(
				(blob) => {
					if (!open.current) return;
					if (blob)
						onCapture(new File([blob], "Photo.jpg", { type: "image/jpeg" }));
					else {
						setBusy(false);
						setError("Couldn’t take the photo. Try again.");
					}
				},
				"image/jpeg",
				0.86,
			);
		} else {
			setBusy(false);
			setError("Couldn’t take the photo. Try again.");
		}
	};

	const stopRecording = () => {
		const current = recorder.current;
		if (current?.state === "recording") current.stop();
	};

	const startRecording = () => {
		if (!camera.current || recorder.current) return;
		held.current = true;
		if (typeof MediaRecorder === "undefined") {
			setError("Video capture is unavailable in this browser.");
			return;
		}
		try {
			const mimeType = [
				"video/mp4",
				"video/webm;codecs=vp8,opus",
				"video/webm",
			].find((type) => MediaRecorder.isTypeSupported(type));
			const input = new MediaStream([
				...camera.current.getVideoTracks(),
				...(sound ? (microphone.current?.getAudioTracks() ?? []) : []),
			]);
			const current = new MediaRecorder(input, {
				mimeType,
				videoBitsPerSecond: 2_500_000,
			});
			recorder.current = current;
			const chunks: Blob[] = [];
			let bytes = 0;
			current.ondataavailable = ({ data }) => {
				if (!data.size) return;
				chunks.push(data);
				bytes += data.size;
				if (bytes >= MAX_MEDIA_BYTES * 0.9) stopRecording();
			};
			current.onstop = () => {
				clearTimeout(mediaLimit.current ?? undefined);
				if (!open.current || recorder.current !== current) return;
				recorder.current = null;
				setRecording(false);
				setBusy(false);
				const type = (
					current.mimeType ||
					chunks[0]?.type ||
					"video/webm"
				).split(";")[0];
				const file = new File(
					chunks,
					type === "video/mp4" ? "Video.mp4" : "Video.webm",
					{ type },
				);
				if (file.size > 0 && file.size <= MAX_MEDIA_BYTES) onCapture(file);
				else
					setError("Couldn’t save this clip. Try recording a shorter video.");
			};
			current.onerror = () => {
				clearTimeout(mediaLimit.current ?? undefined);
				if (!open.current || recorder.current !== current) return;
				recorder.current = null;
				setRecording(false);
				setBusy(false);
				setError("Couldn’t record a video. Try again.");
			};
			current.start(250);
			setBusy(true);
			setRecording(true);
			setError("");
			mediaLimit.current = setTimeout(stopRecording, CLIP_LIMIT_MS);
		} catch {
			recorder.current = null;
			setError("Couldn’t start recording. Try again.");
		}
	};

	const press = () => {
		if (!ready || busy || gesture.current !== null) return;
		held.current = false;
		gesture.current = setTimeout(startRecording, HOLD_MS);
	};
	const release = (cancelled = false) => {
		if (gesture.current === null) return;
		clearTimeout(gesture.current);
		gesture.current = null;
		if (held.current) {
			if (cancelled) {
				const current = recorder.current;
				recorder.current = null;
				clearTimeout(mediaLimit.current ?? undefined);
				if (current?.state === "recording") current.stop();
				setBusy(false);
				setRecording(false);
			} else stopRecording();
		} else if (!cancelled) takePhoto();
	};
	const toggleSound = async () => {
		if (microphone.current) {
			for (const track of microphone.current.getAudioTracks())
				track.enabled = !sound;
			setSound(!sound);
			return;
		}
		try {
			const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (!open.current || microphone.current) {
				stopStream(audio);
				return;
			}
			microphone.current = audio;
			setSound(true);
		} catch {
			if (open.current)
				setError("Microphone unavailable. You can record without sound.");
		}
	};

	return (
		<dialog
			ref={dialog}
			aria-label="Wave camera"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black text-white"
		>
			<video
				ref={preview}
				autoPlay
				playsInline
				muted
				onPlaying={() => setReady(true)}
				className={`absolute inset-0 size-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
			>
				<track kind="captions" />
			</video>
			<div className="absolute inset-x-0 top-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between px-4">
				<button
					type="button"
					className={controlStyle}
					aria-label="Close camera"
					onClick={onClose}
				>
					<X size={22} />
				</button>
				{recording && (
					<span
						role="status"
						className="absolute top-14 left-1/2 -translate-x-1/2 rounded-full border border-white/20 bg-[#0d0f14]/95 px-4 py-2 text-sm"
					>
						<span className="mr-1.5 text-[#FF526B]" aria-hidden="true">
							●
						</span>
						Recording
					</span>
				)}
				<div className="flex gap-2">
					<button
						type="button"
						className={controlStyle}
						aria-label={sound ? "Mute video sound" : "Enable video sound"}
						disabled={!ready || busy}
						onClick={() => void toggleSound()}
					>
						{sound ? <Mic size={20} /> : <MicOff size={20} />}
					</button>
					<button
						type="button"
						className={controlStyle}
						aria-label="Flip camera"
						disabled={!ready || busy}
						onClick={() => {
							setReady(false);
							setError("");
							setFacing((value) =>
								value === "environment" ? "user" : "environment",
							);
						}}
					>
						<SwitchCamera size={22} />
					</button>
				</div>
			</div>
			<div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
				<button
					type="button"
					aria-label="Take photo"
					aria-description="Hold to record a video"
					disabled={!ready}
					className={`grid size-[84px] touch-none select-none place-items-center rounded-full border-[3px] bg-[#0d0f14]/95 active:scale-95 disabled:opacity-75 motion-safe:transition ${recording ? "scale-105 border-[#FF526B]" : "border-white"}`}
					onContextMenu={(event) => event.preventDefault()}
					onPointerDown={(event) => {
						if (event.button !== 0 || !event.isPrimary) return;
						event.currentTarget.setPointerCapture(event.pointerId);
						press();
					}}
					onPointerUp={(event) => {
						if (event.isPrimary) release();
					}}
					onLostPointerCapture={() => release(true)}
					onPointerCancel={() => release(true)}
					onKeyDown={(event) => {
						if (event.key !== " " && event.key !== "Enter") return;
						event.preventDefault();
						if (!event.repeat) press();
					}}
					onKeyUp={(event) => {
						if (event.key !== " " && event.key !== "Enter") return;
						event.preventDefault();
						release();
					}}
					onBlur={() => release(true)}
					onClick={(event) => {
						if (event.detail === 0) takePhoto();
					}}
				>
					<span
						className={`block size-[62px] motion-safe:transition-all motion-safe:duration-150 ${recording ? "scale-[0.57] rounded-[13px] bg-[#FF526B]" : "rounded-full bg-white"}`}
					/>
				</button>
				<p
					role={error ? "alert" : undefined}
					className="rounded-full bg-[#0d0f14]/95 px-3 py-1.5 text-center text-sm"
				>
					{error ||
						(!ready
							? "Opening camera…"
							: recording
								? "Release to finish"
								: busy
									? "Taking photo…"
									: "Tap for photo · Hold for video")}
				</p>
			</div>
		</dialog>
	);
}
