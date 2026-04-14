import type { CallKind, CallSignal } from "@wave/db/schemas/call.schemas";
import { setAudioModeAsync } from "expo-audio";
import { NativeModules, Platform } from "react-native";
import type {
	MediaStream,
	MediaStreamTrack,
	RTCIceCandidate,
} from "react-native-webrtc";
import type { CameraFacing } from "./call-store";
import { logError, logInfo, logWarn } from "./logger";

type PeerSignal = Exclude<CallSignal, { type: "connected" | "heartbeat" }>;
type Candidate = Extract<PeerSignal, { type: "candidate" }>;

export const callsSupported =
	(Platform.OS === "ios" || Platform.OS === "android") &&
	!!NativeModules.WebRTCModule;

const cameraSettings = { width: 640, height: 480, frameRate: 24 };
let audioRoute = Promise.resolve();
function setRoute(speaker: boolean | null) {
	const next = audioRoute
		.catch(() => {})
		.then(() =>
			setAudioModeAsync({
				allowsRecording: speaker !== null,
				playsInSilentMode: true,
				shouldRouteThroughEarpiece: speaker === false,
			}),
		);
	audioRoute = next;
	return next;
}

export async function openCallPeer({
	kind,
	iceServers,
	abort,
	send,
	onConnected,
	onDisconnected,
	onLocalVideo,
	onRemoteVideo,
}: {
	kind: CallKind;
	iceServers: {
		urls: string | string[];
		username?: string;
		credential?: string;
	}[];
	abort: AbortSignal;
	send: (signal: PeerSignal) => Promise<void>;
	onConnected: () => void;
	onDisconnected: () => void;
	onLocalVideo: (url: string) => void;
	onRemoteVideo: (url: string) => void;
}) {
	const { RTCPeerConnection, mediaDevices } = await import(
		"react-native-webrtc"
	);
	if (abort.aborted) throw new Error("Call ended.");
	const video = kind === "video";
	const peer = new RTCPeerConnection({ iceServers });
	const remoteTracks = new Set<MediaStreamTrack>();
	const pendingCandidates: Candidate[] = [];
	let local: MediaStream | undefined;
	let closed = false;
	let disconnectTimer: ReturnType<typeof setTimeout> | undefined;
	let signals = Promise.resolve();

	const stopStream = (stream: MediaStream) => {
		for (const track of stream.getTracks()) track.stop();
		stream.release();
	};
	const close = () => {
		if (closed) return;
		closed = true;
		abort.removeEventListener("abort", close);
		clearTimeout(disconnectTimer);
		peer.onicecandidate = null;
		peer.onconnectionstatechange = null;
		peer.ontrack = null;
		for (const track of remoteTracks) track.stop();
		if (local) stopStream(local);
		peer.close();
		void setRoute(null).catch(() => {});
	};
	abort.addEventListener("abort", close);
	try {
		await setRoute(video);
		if (abort.aborted) throw new Error("Call ended.");
		const stream = await mediaDevices.getUserMedia({
			audio: true,
			video: video ? { ...cameraSettings, facingMode: "user" } : false,
		});
		if (closed) {
			stopStream(stream);
			throw new Error("Call ended.");
		}
		local = stream;
		logInfo(
			"call",
			"Microphone/camera started",
			`audio ${stream.getAudioTracks().length}, video ${stream.getVideoTracks().length}`,
		);
		if (!stream.getAudioTracks().length)
			throw new Error("Couldn’t start the microphone.");
		if (video && !stream.getVideoTracks().length)
			throw new Error("Couldn’t start the camera.");
		for (const track of stream.getTracks()) peer.addTrack(track, stream);
		if (video) onLocalVideo(stream.toURL());
	} catch (error) {
		logError(
			"call",
			"Couldn't start microphone/camera",
			error instanceof Error ? error.message : String(error),
		);
		close();
		throw error;
	}
	// Which kind of route ICE finds tells us whether a TURN relay was needed or missing.
	const candidateTypes = new Set<string>();
	(
		peer as unknown as { oniceconnectionstatechange: (() => void) | null }
	).oniceconnectionstatechange = () => {
		if (closed) return;
		const ice = peer.iceConnectionState;
		const log =
			ice === "failed" ? logError : ice === "disconnected" ? logWarn : logInfo;
		log(
			"call",
			`ICE ${ice}`,
			`local candidates: ${[...candidateTypes].join(", ") || "none"}`,
		);
	};

	peer.onicecandidate = ({
		candidate,
	}: {
		candidate?: RTCIceCandidate | null;
	}) => {
		if (closed || !candidate?.candidate) return;
		const type = / typ (\w+)/.exec(candidate.candidate)?.[1];
		if (type) candidateTypes.add(type);
		void send({
			type: "candidate",
			candidate: candidate.candidate,
			sdpMid: candidate.sdpMid ?? null,
			sdpMLineIndex: candidate.sdpMLineIndex ?? null,
		}).catch(onDisconnected);
	};
	peer.ontrack = ({
		track,
		streams,
	}: {
		track: MediaStreamTrack | null;
		streams: MediaStream[];
	}) => {
		if (!track || closed) return;
		if (track.kind === "video" && !video) {
			track.enabled = false;
			return;
		}
		// Native WebRTC plays enabled remote audio tracks through its audio device.
		track.enabled = true;
		remoteTracks.add(track);
		const stream = streams[0];
		logInfo("call", `Receiving their ${track.kind}`);
		if (track.kind === "video" && stream) onRemoteVideo(stream.toURL());
		else if (track.kind === "video")
			logWarn("call", "Remote video arrived without a stream");
	};
	peer.onconnectionstatechange = () => {
		clearTimeout(disconnectTimer);
		if (closed) return;
		logInfo("call", `Connection ${peer.connectionState}`);
		if (peer.connectionState === "connected") onConnected();
		if (peer.connectionState === "failed" || peer.connectionState === "closed")
			onDisconnected();
		if (peer.connectionState === "disconnected")
			disconnectTimer = setTimeout(onDisconnected, 5_000);
	};
	return {
		async offer() {
			const description = await peer.createOffer({
				offerToReceiveAudio: true,
				offerToReceiveVideo: video,
			});
			if (closed) return;
			await peer.setLocalDescription(description);
			if (!closed) await send({ type: "offer", sdp: description.sdp });
		},
		receive(signal: PeerSignal) {
			// ICE may arrive before SDP, and events can arrive while native SDP calls are running.
			signals = signals
				.then(async () => {
					if (closed) return;
					if (signal.type === "candidate") {
						if (peer.remoteDescription) await peer.addIceCandidate(signal);
						else if (pendingCandidates.length < 128)
							pendingCandidates.push(signal);
						return;
					}
					await peer.setRemoteDescription(signal);
					for (const candidate of pendingCandidates.splice(0)) {
						if (closed) return;
						await peer.addIceCandidate(candidate);
					}
					if (signal.type !== "offer" || closed) return;
					const description = await peer.createAnswer();
					if (closed) return;
					await peer.setLocalDescription(description);
					if (!closed) await send({ type: "answer", sdp: description.sdp });
				})
				.catch((error: unknown) => {
					logError(
						"call",
						`Couldn't apply ${signal.type} from the other phone`,
						error instanceof Error ? error.message : String(error),
					);
					if (!closed) onDisconnected();
				});
		},
		setMuted(muted: boolean) {
			for (const track of local?.getAudioTracks() ?? []) track.enabled = !muted;
		},
		setSpeaker(speaker: boolean) {
			return closed ? Promise.resolve() : setRoute(speaker);
		},
		setCameraEnabled(enabled: boolean) {
			const track = local?.getVideoTracks()[0];
			if (track && !closed) track.enabled = enabled;
		},
		async setCameraFacing(facingMode: CameraFacing) {
			const track = local?.getVideoTracks()[0];
			if (!track || closed) return;
			await track.applyConstraints({ ...cameraSettings, facingMode });
		},
		close,
	};
}
