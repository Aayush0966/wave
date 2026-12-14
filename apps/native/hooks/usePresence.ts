import { PRESENCE_FRESH_MS } from "@wave/db/schemas/together.schemas";
import { formatLastSeen, useChatStore } from "@wave/state";
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { apiClient } from "@/lib/api-client";
import { trpc } from "@/lib/trpc-client";

const HEARTBEAT_MS = 60_000;
const VIEWING_MS = 30_000;
const client =
	Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
const timeZone = (() => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone;
	} catch {
		return undefined;
	}
})();

/** Tells the server when Wave is open, in the background or gone, so last seen stays honest. */
export function usePresenceHeartbeat(userId: string) {
	useEffect(() => {
		if (!userId) return;
		let timer: ReturnType<typeof setInterval> | null = null;
		const beat = (state: "active" | "background") =>
			void apiClient.presence.heartbeat
				.mutate({ state, client, timeZone })
				.catch(() => {});
		const start = () => {
			beat("active");
			if (timer) clearInterval(timer);
			timer = setInterval(() => beat("active"), HEARTBEAT_MS);
		};
		// Keep reporting "background" while the process is alive (other apps in front), so
		// the other person sees "Wave in background" rather than "last seen". Once the OS
		// suspends or kills Wave the beats stop and the server ages them to offline.
		const stop = () => {
			if (timer) clearInterval(timer);
			beat("background");
			timer = setInterval(() => beat("background"), HEARTBEAT_MS);
		};
		if (AppState.currentState === "active") start();
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") start();
			else if (state === "background") stop();
		});
		return () => {
			subscription.remove();
			if (timer) clearInterval(timer);
		};
	}, [userId]);
}

/** Lets the other person see you're reading this conversation, or recording a voice note in it. */
export function useChatActivity(
	chatId: string,
	focused: boolean,
	recording: boolean,
) {
	const sent = useRef<string | null>(null);
	useEffect(() => {
		if (!chatId) return;
		const send = (activity: "viewing" | "recording" | "left") => {
			sent.current = activity;
			void apiClient.presence.activity
				.mutate({ chatId, activity })
				.catch(() => {});
		};
		if (!focused || AppState.currentState !== "active") {
			if (sent.current && sent.current !== "left") send("left");
			return;
		}
		const activity = recording ? "recording" : "viewing";
		send(activity);
		const timer = setInterval(() => {
			if (AppState.currentState === "active") send(activity);
		}, VIEWING_MS);
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "background") send("left");
			else if (state === "active") send(activity);
		});
		return () => {
			clearInterval(timer);
			subscription.remove();
		};
	}, [chatId, focused, recording]);
	useEffect(
		() => () => {
			if (sent.current && sent.current !== "left")
				void apiClient.presence.activity
					.mutate({ chatId, activity: "left" })
					.catch(() => {});
		},
		[chatId],
	);
}

export type PeerPresence = {
	hidden: boolean;
	hiddenBy?: "yours" | "theirs";
	state: "active" | "background" | "offline" | null;
	lastSeenAt: Date | null;
	/** When they last had Wave open in front of them, not merely running. */
	lastActiveAt: Date | null;
	onlineSince?: string | Date | null;
	lastOpenedAt?: string | Date | null;
	lastBackgroundAt?: string | Date | null;
	client: string | null;
	timeZone: string | null;
	typicalReplySeconds: number | null;
};

/** What we know about the other person right now: the server's last word, updated live by realtime events. */
export function usePeerPresence(
	userId: string | undefined,
): PeerPresence | null {
	const query = trpc.presence.get.useQuery(
		{ userId: userId ?? "" },
		{
			enabled: !!userId,
			staleTime: 30_000,
			refetchInterval: 60_000,
			retry: false,
		},
	);
	const live = useChatStore((state) =>
		userId ? state.peerStatus[userId] : undefined,
	);
	const data = query.data;
	if (!data) return null;
	if (data.hidden)
		return {
			hidden: true,
			hiddenBy: data.reason,
			state: null,
			lastSeenAt: null,
			lastActiveAt: null,
			client: null,
			timeZone: data.timeZone,
			typicalReplySeconds: data.typicalReplySeconds,
		};
	const serverAt = data.lastSeenAt ? new Date(data.lastSeenAt) : null;
	const liveAt = live ? new Date(live.at) : null;
	const useLive = !!liveAt && (!serverAt || liveAt > serverAt);
	const state =
		useLive && live ? live.state : (data.state as PeerPresence["state"]);
	const serverActiveAt = data.lastActiveAt ? new Date(data.lastActiveAt) : null;
	const liveActiveAt = useLive && live?.state === "active" ? liveAt : null;
	return {
		hidden: false,
		state,
		lastSeenAt: useLive ? liveAt : serverAt,
		onlineSince: data.onlineSince,
		lastOpenedAt: data.lastOpenedAt,
		lastBackgroundAt: data.lastBackgroundAt,
		lastActiveAt:
			liveActiveAt && (!serverActiveAt || liveActiveAt > serverActiveAt)
				? liveActiveAt
				: serverActiveAt,
		client: useLive && live ? live.client : data.client,
		timeZone: data.timeZone,
		typicalReplySeconds: data.typicalReplySeconds,
	};
}

const clientNames: Record<string, string> = {
	ios: "iPhone",
	android: "phone",
	web: "the web",
};

export type PresenceStatus = {
	kind: "hidden" | "online" | "background" | "offline";
	/** Short line for the chat header. */
	label: string;
	/** Longer line for the conversation settings sheet. */
	detail: string;
	live: boolean;
};

/**
 * The one place that turns presence into words, so the chat header and the settings
 * sheet can never disagree.
 *
 * - online: Wave is open on their screen right now.
 * - background: Wave is still running but they switched to another app (or locked the
 *   phone) in the last few minutes. We can't see what they do elsewhere, only that Wave
 *   is alive and not in front.
 * - offline: Wave stopped reporting: swiped away, killed by the OS, or no internet.
 *   "Last seen" is the last time Wave was actually open in front of them.
 */
export function describePresence(
	peer: PeerPresence | null,
	now: Date,
	first = "They",
): PresenceStatus | null {
	if (!peer) return null;
	if (peer.hidden)
		return {
			kind: "hidden",
			label: "",
			detail:
				peer.hiddenBy === "yours"
					? "Hidden because you turned off last seen"
					: `${first} keeps last seen private`,
			live: false,
		};
	const on = peer.client && clientNames[peer.client];
	// A realtime "online" can outlive the app if it was killed before saying goodbye;
	// heartbeats arrive every minute, so silence this long means it's gone.
	const stale =
		!!peer.lastSeenAt &&
		now.getTime() - peer.lastSeenAt.getTime() >= PRESENCE_FRESH_MS;
	const state = stale ? "offline" : peer.state;
	if (state === "active")
		return {
			kind: "online",
			label: on ? `Online on ${on}` : "Online",
			detail: on ? `Online on ${on}` : "Online",
			live: true,
		};
	const seenAt = peer.lastActiveAt ?? peer.lastSeenAt;
	const seen = seenAt ? formatLastSeen(seenAt, now) : null;
	if (state === "background")
		return {
			kind: "background",
			label: "Away · Wave in background",
			detail: seen
				? `Away · Wave in background, last opened ${seen}`
				: "Away · Wave in background",
			live: false,
		};
	return {
		kind: "offline",
		label: seen ? `Last seen ${seen}` : "Offline",
		detail: seen ? `Last seen ${seen}${on ? ` on ${on}` : ""}` : "A while ago",
		live: false,
	};
}
