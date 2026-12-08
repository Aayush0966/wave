import { TRPCClientError } from "@trpc/client";
import {
	type CallInvite,
	type CallKey,
	type CallKind,
	type CallSignal,
	type CallStatus,
	callAcceptedEventSchema,
	callFinishedEventSchema,
	callInviteEventSchema,
	callRingMs,
	callSignalEventSchema,
} from "@wave/db/schemas/call.schemas";
import { retainChatChannel, retainUserChannel } from "@wave/state";
import {
	getRecordingPermissionsAsync,
	requestRecordingPermissionsAsync,
} from "expo-audio";
import { randomUUID } from "expo-crypto";
import {
	getCameraPermissionsAsync,
	requestCameraPermissionsAsync,
} from "expo-image-picker";
import { AppState, Keyboard } from "react-native";
import { pausePlayingVoice } from "@/components/chat/VoicePlayer";
import { apiClient } from "./api-client";
import { type CallAudioRoute, selectCallAudioRoute } from "./call-audio";
import { type CallPeer, useCallStore } from "./call-store";
import { logError, logInfo, logWarn } from "./logger";
import { pusherClient } from "./pusher-client";
import { toast } from "./toast";
import { callsSupported, openCallPeer } from "./webrtc-call";

export { callsSupported };

/** Used only if the server can't be reached for relay credentials. */
const fallbackIceServers = [{ urls: "stun:stun.l.google.com:19302" }];

/** STUN alone fails between phones on mobile data; the server hands out TURN relays. */
async function loadIceServers() {
	try {
		const { iceServers, relay } = await rpc.iceServers.query();
		logInfo(
			"call",
			relay ? "Using TURN relay" : "No TURN relay configured on the server",
			`${iceServers.length} ICE server entries`,
		);
		return iceServers;
	} catch (error) {
		logWarn(
			"call",
			"Couldn't load ICE servers; using STUN only",
			describe(error),
		);
		return fallbackIceServers;
	}
}

const describe = (error: unknown) =>
	error instanceof Error ? error.message : String(error);
const rpc = apiClient.voiceCall;
const state = useCallStore.getState;
type EndMethod = "decline" | "end";
type Session = {
	key: CallKey;
	kind: CallKind;
	userId: string;
	abort: AbortController;
	release: () => void;
	ready: Promise<boolean>;
	invitation?: Promise<{ expiresAt: number }>;
	connection?: ReturnType<typeof openCallPeer>;
	timeout?: ReturnType<typeof setTimeout>;
	heartbeat?: ReturnType<typeof setInterval>;
	permissionPrompt?: boolean;
	switchingCamera?: boolean;
};
let user: string | null = null;
let live: Session | null = null;
let starting = false;
let crossedInvite: CallInvite | null = null;
const pendingEnds = new Map<
	string,
	{ key: CallKey; userId: string; method: EndMethod }
>();

async function sendEnd(job: {
	key: CallKey;
	userId: string;
	method: EndMethod;
}) {
	if (user !== job.userId) return;
	pendingEnds.delete(job.key.callId);
	try {
		await rpc[job.method].mutate(job.key);
	} catch (error) {
		const code =
			error instanceof TRPCClientError ? error.data?.code : undefined;
		if (!code || code === "INTERNAL_SERVER_ERROR" || code === "TIMEOUT")
			pendingEnds.set(job.key.callId, job);
	}
}

function clear(session: Session, result: CallStatus, method?: EndMethod) {
	if (live !== session) return;
	live = null;
	session.abort.abort();
	clearTimeout(session.timeout);
	clearInterval(session.heartbeat);
	session.release();
	state().finish(session.key.callId, result);
	state().reset(session.key.callId);
	if (method) {
		const job = { key: session.key, userId: session.userId, method };
		// Cancellation may race with the invite response. End only after the invite settles.
		if (session.invitation)
			void session.invitation.then(
				() => sendEnd(job),
				() => sendEnd(job),
			);
		else void sendEnd(job);
	}
}

function fail(session: Session, error?: unknown) {
	if (live !== session) return;
	const status = state().current?.status;
	logError(
		"call",
		`${session.kind} call failed while ${status ?? "idle"}`,
		error === undefined ? "connection lost" : describe(error),
	);
	clear(session, status === "ringing" ? "missed" : "answered", "end");
	toast.error(
		error instanceof Error ? error.message : "The call connection was lost.",
	);
}

function ringUntil(session: Session, expiresAt: number) {
	if (live !== session || state().current?.status !== "ringing") return;
	clearTimeout(session.timeout);
	session.timeout = setTimeout(
		() => clear(session, "missed", "end"),
		Math.max(0, Math.min(callRingMs, expiresAt - Date.now())),
	);
}

/**
 * Android reports the app as "background" while a permission dialog is up, and the
 * permission result lands before it flips back to "active". Wait for that, so a
 * first-time camera prompt doesn't silently cancel the call.
 */
function settledAppState(timeoutMs = 1500) {
	if (AppState.currentState === "active")
		return Promise.resolve(AppState.currentState);
	return new Promise<string | null | undefined>((resolve) => {
		const timer = setTimeout(() => {
			subscription.remove();
			resolve(AppState.currentState);
		}, timeoutMs);
		const subscription = AppState.addEventListener("change", (next) => {
			if (next !== "active") return;
			clearTimeout(timer);
			subscription.remove();
			resolve(next);
		});
	});
}

async function requestCallPermissions(kind: CallKind) {
	let permission = await getRecordingPermissionsAsync();
	if (!permission.granted && permission.canAskAgain)
		permission = await requestRecordingPermissionsAsync();
	if (!permission.granted)
		throw new Error(
			"Allow microphone access in Settings to make or answer calls.",
		);
	if (kind === "video") {
		let camera = await getCameraPermissionsAsync();
		if (!camera.granted && camera.canAskAgain)
			camera = await requestCameraPermissionsAsync();
		if (!camera.granted)
			throw new Error(
				"Allow camera access in Settings to make or answer video calls.",
			);
	}
}

function sendSignal(session: Session, payload: CallSignal) {
	if (live !== session) return Promise.resolve();
	return rpc.signal.mutate({ ...session.key, payload });
}

function connect(session: Session) {
	clearTimeout(session.timeout);
	state().connect(session.key.callId);
	session.timeout = setTimeout(
		() => fail(session, new Error("Couldn’t connect the call.")),
		20_000,
	);
	pausePlayingVoice();
	logInfo("call", `Connecting ${session.kind} call`, session.key.callId);
	const connection = loadIceServers().then((iceServers) =>
		openCallPeer({
			kind: session.kind,
			iceServers,
			abort: session.abort.signal,
			send: (signal) => sendSignal(session, signal),
			onConnected: () => {
				if (live !== session || state().current?.status !== "connecting")
					return;
				clearTimeout(session.timeout);
				state().activate(session.key.callId);
				void sendSignal(session, { type: "connected" }).catch((error) =>
					fail(session, error),
				);
				session.heartbeat = setInterval(() => {
					void sendSignal(session, { type: "heartbeat" }).catch((error) =>
						fail(session, error),
					);
				}, 25_000);
			},
			onDisconnected: () => fail(session),
			onLocalVideo: (localUrl) =>
				state().setVideo(session.key.callId, { localUrl }),
			onRemoteVideo: (remoteUrl) =>
				state().setVideo(session.key.callId, { remoteUrl }),
		}),
	);
	session.connection = connection;
	return connection;
}

function attach(
	key: CallKey,
	peer: CallPeer,
	userId: string,
	direction: "in" | "out",
	kind: CallKind,
) {
	if (!state().start({ ...key, peer, direction, kind })) return null;
	Keyboard.dismiss();
	const { channel, release } = retainChatChannel(pusherClient, key.chatId);
	let resolveReady: (ok: boolean) => void = () => {};
	const ready = new Promise<boolean>((resolve) => {
		resolveReady = resolve;
	});
	const readyTimer = setTimeout(() => resolveReady(false), 8_000);
	const onSubscribed = () => {
		clearTimeout(readyTimer);
		resolveReady(true);
	};
	const session: Session = {
		key,
		kind,
		userId,
		ready,
		abort: new AbortController(),
		release: () => {
			clearTimeout(readyTimer);
			resolveReady(false);
			channel.unbind("pusher:subscription_succeeded", onSubscribed);
			channel.unbind("call-accepted", accepted);
			channel.unbind("call-declined", ended);
			channel.unbind("call-ended", ended);
			channel.unbind("call-signal", signal);
			release();
		},
	};
	const matches = (event: CallKey & { fromUserId: string }) =>
		live === session &&
		event.callId === key.callId &&
		event.chatId === key.chatId &&
		event.fromUserId === peer.id;
	const accepted = (data: unknown) => {
		const event = callAcceptedEventSchema.safeParse(data);
		if (
			!event.success ||
			!matches(event.data) ||
			direction !== "out" ||
			state().current?.status !== "ringing"
		)
			return;
		void connect(session)
			.then((connection) => connection.offer())
			.catch((error) => fail(session, error));
	};
	const ended = (data: unknown) => {
		const event = callFinishedEventSchema.safeParse(data);
		// On another device with the same account, the end still applies to this call.
		if (
			event.success &&
			live === session &&
			event.data.callId === key.callId &&
			event.data.chatId === key.chatId
		)
			clear(session, event.data.payload.status);
	};
	const signal = (data: unknown) => {
		const event = callSignalEventSchema.safeParse(data);
		if (!event.success || !matches(event.data)) return;
		const { payload } = event.data;
		if (payload.type === "connected" || payload.type === "heartbeat") return;
		void session.connection
			?.then((connection) => connection.receive(payload))
			.catch((error) => fail(session, error));
	};
	live = session;
	channel.bind("pusher:subscription_succeeded", onSubscribed);
	channel.bind("call-accepted", accepted);
	channel.bind("call-declined", ended);
	channel.bind("call-ended", ended);
	channel.bind("call-signal", signal);
	if (channel.subscribed) onSubscribed();
	return session;
}

function presentInvite(event: CallInvite, userId: string) {
	if (
		AppState.currentState === "background" ||
		event.fromUserId === userId ||
		event.payload.expiresAt <= Date.now()
	)
		return;
	if (live) {
		if (
			live.key.chatId === event.chatId &&
			live.key.callId !== event.callId &&
			state().current?.direction === "out"
		)
			crossedInvite = event;
		return;
	}
	const {
		callId,
		chatId,
		fromUserId,
		payload: { name, image, expiresAt, kind },
	} = event;
	const session = attach(
		{ callId, chatId },
		{ id: fromUserId, name, image },
		userId,
		"in",
		kind,
	);
	if (session) ringUntil(session, expiresAt);
}

export function listenForCalls(userId: string) {
	if (!callsSupported) return;
	user = userId;
	const { channel, release } = retainUserChannel(pusherClient, userId);
	const onInvite = (data: unknown) => {
		const event = callInviteEventSchema.safeParse(data);
		if (event.success) presentInvite(event.data, userId);
	};
	const onReconnect = () => {
		for (const job of pendingEnds.values())
			if (job.userId === userId) void sendEnd(job);
	};
	const app = AppState.addEventListener("change", (next) => {
		const session = live;
		if (next === "active") onReconnect();
		if (session && next === "background" && !session.permissionPrompt)
			endCall();
	});
	channel.bind("call-invite", onInvite);
	channel.bind("video-call-invite", onInvite);
	pusherClient.connection.bind("connected", onReconnect);
	onReconnect();
	return () => {
		endCall();
		user = null;
		crossedInvite = null;
		channel.unbind("call-invite", onInvite);
		channel.unbind("video-call-invite", onInvite);
		pusherClient.connection.unbind("connected", onReconnect);
		app.remove();
		release();
	};
}

export async function startCall(
	chatId: string,
	peer: CallPeer,
	kind: CallKind,
) {
	if (!callsSupported || !user || starting || live) return;
	const userId = user;
	let session: Session | null = null;
	starting = true;
	try {
		logInfo("call", `Starting ${kind} call`, chatId);
		await requestCallPermissions(kind);
		if (user !== userId || live || (await settledAppState()) === "background") {
			logWarn("call", "Call start abandoned", "app left the foreground");
			return;
		}
		session = attach(
			{ chatId, callId: randomUUID() },
			peer,
			userId,
			"out",
			kind,
		);
		if (!session) return;
		if (!(await session.ready))
			throw new Error("Couldn’t reach Wave. Check your connection.");
		if (session.abort.signal.aborted) return;
		ringUntil(session, Date.now() + callRingMs);
		const invite = kind === "video" ? rpc.inviteVideo : rpc.invite;
		session.invitation = invite.mutate(session.key);
		const { expiresAt } = await session.invitation;
		ringUntil(session, expiresAt);
	} catch (error) {
		if (session) fail(session, error);
		else {
			logError("call", "Couldn't start the call", describe(error));
			toast.error(
				error instanceof Error ? error.message : "Couldn’t start the call.",
			);
		}
		const incoming = crossedInvite;
		if (incoming && user === userId) presentInvite(incoming, userId);
	} finally {
		crossedInvite = null;
		starting = false;
	}
}

export async function acceptCall() {
	const session = live;
	if (
		!session ||
		session.permissionPrompt ||
		state().current?.status !== "ringing"
	)
		return;
	session.permissionPrompt = true;
	try {
		logInfo("call", `Answering ${session.kind} call`, session.key.callId);
		await requestCallPermissions(session.kind);
		session.permissionPrompt = false;
		if (live !== session) return;
		if ((await settledAppState()) === "background") {
			logWarn("call", "Answer abandoned", "app left the foreground");
			clear(session, "missed", "end");
			return;
		}
		if (!(await session.ready))
			throw new Error("Couldn’t reach Wave. Check your connection.");
		if (live !== session) return;
		await connect(session);
		if (live === session) await rpc.accept.mutate(session.key);
	} catch (error) {
		logError("call", "Couldn't answer the call", describe(error));
		if (live !== session) return;
		clear(session, "missed", "end");
		toast.error(
			error instanceof Error ? error.message : "Couldn’t answer the call.",
		);
	} finally {
		session.permissionPrompt = false;
	}
}

export function endCall(decline = false) {
	if (!live) return;
	const ringing = state().current?.status === "ringing";
	clear(
		live,
		ringing ? (decline ? "declined" : "missed") : "answered",
		decline ? "decline" : "end",
	);
}

export async function toggleCallMute() {
	const session = live;
	const call = state().current;
	if (!session?.connection || call?.status !== "active") return;
	try {
		const connection = await session.connection;
		if (live !== session) return;
		const muted = !state().current?.muted;
		connection.setMuted(muted);
		state().setAudio(call.callId, { muted });
	} catch {
		if (live === session) toast.error("Couldn’t change the microphone.");
	}
}

export async function changeCallAudioRoute(route: CallAudioRoute) {
	const session = live;
	const call = state().current;
	if (!session || call?.status !== "active") return;
	try {
		await selectCallAudioRoute(route, session.abort.signal);
		if (live === session) {
			state().setAudio(call.callId, { speaker: route.kind === "speaker" });
		}
	} catch (error) {
		if (live === session) {
			toast.error(
				error instanceof Error ? error.message : "Couldn’t change call audio.",
			);
		}
	}
}

export async function changeCallCamera(control: "enabled" | "facing") {
	const session = live;
	if (!session?.connection) return;
	try {
		const connection = await session.connection;
		const call = state().current;
		if (
			live !== session ||
			session.switchingCamera ||
			call?.status !== "active" ||
			!call.video
		)
			return;
		if (control === "enabled") {
			const cameraEnabled = !call.video.cameraEnabled;
			connection.setCameraEnabled(cameraEnabled);
			state().setVideo(call.callId, { cameraEnabled });
		} else if (call.video.cameraEnabled) {
			session.switchingCamera = true;
			try {
				const facing = call.video.facing === "user" ? "environment" : "user";
				await connection.setCameraFacing(facing);
				state().setVideo(call.callId, { facing });
			} finally {
				session.switchingCamera = false;
			}
		}
	} catch {
		if (live === session) toast.error("Couldn’t change the call camera.");
	}
}
