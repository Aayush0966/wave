import type { CallSignal } from "@wave/db/schemas/call.schemas";
import { setAudioModeAsync } from "expo-audio";
import { NativeModules, Platform } from "react-native";
import type {
	MediaStream,
	MediaStreamTrack,
	RTCIceCandidate,
} from "react-native-webrtc";

type PeerSignal = Exclude<CallSignal, { type: "connected" | "heartbeat" }>;
type Candidate = Extract<PeerSignal, { type: "candidate" }>;

export const voiceCallsSupported =
	(Platform.OS === "ios" || Platform.OS === "android") &&
	!!NativeModules.WebRTCModule;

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

export async function openVoicePeer({
	iceServers,
	abort,
	send,
	onConnected,
	onDisconnected,
}: {
	iceServers: { urls: string }[];
	abort: AbortSignal;
	send: (signal: PeerSignal) => Promise<void>;
	onConnected: () => void;
	onDisconnected: () => void;
}) {
	const { RTCPeerConnection, mediaDevices } = await import(
		"react-native-webrtc"
	);
	if (abort.aborted) throw new Error("Call ended.");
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
		await setRoute(false);
		if (abort.aborted) throw new Error("Call ended.");
		const stream = await mediaDevices.getUserMedia({
			audio: true,
			video: false,
		});
		if (closed) {
			stopStream(stream);
			throw new Error("Call ended.");
		}
		local = stream;
		for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);
	} catch (error) {
		close();
		throw error;
	}

	peer.onicecandidate = ({
		candidate,
	}: {
		candidate?: RTCIceCandidate | null;
	}) => {
		if (closed || !candidate?.candidate) return;
		void send({
			type: "candidate",
			candidate: candidate.candidate,
			sdpMid: candidate.sdpMid ?? null,
			sdpMLineIndex: candidate.sdpMLineIndex ?? null,
		}).catch(onDisconnected);
	};
	peer.ontrack = ({ track }: { track?: MediaStreamTrack | null }) => {
		if (!track || closed) return;
		if (track.kind !== "audio") {
			track.enabled = false;
			return;
		}
		// Native WebRTC plays enabled remote audio tracks through its audio device.
		track.enabled = true;
		remoteTracks.add(track);
	};
	peer.onconnectionstatechange = () => {
		clearTimeout(disconnectTimer);
		if (closed) return;
		if (peer.connectionState === "connected") onConnected();
		if (peer.connectionState === "failed" || peer.connectionState === "closed")
			onDisconnected();
		if (peer.connectionState === "disconnected")
			disconnectTimer = setTimeout(onDisconnected, 5_000);
	};
	return {
		async offer() {
			const description = await peer.createOffer({ offerToReceiveAudio: true });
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
				.catch(() => {
					if (!closed) onDisconnected();
				});
		},
		setMuted(muted: boolean) {
			for (const track of local?.getAudioTracks() ?? []) track.enabled = !muted;
		},
		setSpeaker(speaker: boolean) {
			return closed ? Promise.resolve() : setRoute(speaker);
		},
		close,
	};
}
