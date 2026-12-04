import type { CallKey, CallStatus } from "@wave/db/schemas/call.schemas";
import { create } from "@wave/state";

export type CallPeer = { id: string; name: string; image: string | null };
type StartCall = CallKey & { peer: CallPeer; direction: "in" | "out" };
export type VoiceCall = StartCall & {
	status: "ringing" | "connecting" | "active" | "ended";
	muted: boolean;
	speaker: boolean;
	startedAt: number | null;
	duration: number;
	result: CallStatus | null;
};

type CallStore = {
	current: VoiceCall | null;
	start: (call: StartCall) => boolean;
	connect: (id: string) => void;
	activate: (id: string, now?: number) => void;
	finish: (id: string, result: CallStatus, now?: number) => void;
	setAudio: (
		id: string,
		audio: Partial<Pick<VoiceCall, "muted" | "speaker">>,
	) => void;
	reset: (id: string) => void;
};

export const useCallStore = create<CallStore>()((set, get) => {
	const update = (
		id: string,
		change: (call: VoiceCall) => Partial<VoiceCall> | undefined,
	) => {
		const current = get().current;
		if (current?.callId !== id || current.status === "ended") return;
		const next = change(current);
		if (next) set({ current: { ...current, ...next } });
	};
	return {
		current: null,
		start(call) {
			const current = get().current;
			if (current && current.status !== "ended") return false;
			set({
				current: {
					...call,
					status: "ringing",
					muted: false,
					speaker: false,
					startedAt: null,
					duration: 0,
					result: null,
				},
			});
			return true;
		},
		connect(id) {
			update(id, (call) =>
				call.status === "ringing" ? { status: "connecting" } : undefined,
			);
		},
		activate(id, now = Date.now()) {
			update(id, (call) =>
				call.status === "connecting"
					? { status: "active", startedAt: now }
					: undefined,
			);
		},
		finish(id, result, now = Date.now()) {
			update(id, (call) => ({
				status: "ended",
				result,
				duration:
					call.startedAt === null
						? 0
						: Math.max(0, Math.floor((now - call.startedAt) / 1000)),
			}));
		},
		setAudio(id, audio) {
			update(id, (call) => (call.status === "active" ? audio : undefined));
		},
		reset(id) {
			if (get().current?.callId === id) set({ current: null });
		},
	};
});
