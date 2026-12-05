import { useChatStore } from "@wave/state";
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
		const stop = () => {
			if (timer) clearInterval(timer);
			timer = null;
			beat("background");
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
			client: null,
			timeZone: data.timeZone,
			typicalReplySeconds: data.typicalReplySeconds,
		};
	const serverAt = data.lastSeenAt ? new Date(data.lastSeenAt) : null;
	const liveAt = live ? new Date(live.at) : null;
	const useLive = !!liveAt && (!serverAt || liveAt > serverAt);
	return {
		hidden: false,
		state: useLive && live ? live.state : (data.state as PeerPresence["state"]),
		lastSeenAt: useLive ? liveAt : serverAt,
		client: useLive && live ? live.client : data.client,
		timeZone: data.timeZone,
		typicalReplySeconds: data.typicalReplySeconds,
	};
}
