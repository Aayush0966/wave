import { z } from "zod";

export const callRingMs = 30_000;
export const callLeaseMs = 90_000;
export const callStatusSchema = z.enum(["answered", "missed", "declined"]);
export type CallStatus = z.infer<typeof callStatusSchema>;
const callKindSchema = z.enum(["voice", "video"]);
export type CallKind = z.infer<typeof callKindSchema>;

export const callKeySchema = z.object({
	callId: z.uuid(),
	chatId: z.string().min(1),
});
export const callPeerSchema = z.object({
	name: z.string().min(1).max(256),
	image: z.string().nullable(),
});

// Keep individual events below Pusher's payload limit. Media travels over WebRTC.
export const callSignalSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("offer"), sdp: z.string().min(1).max(8000) }),
	z.object({ type: z.literal("answer"), sdp: z.string().min(1).max(8000) }),
	z
		.object({
			type: z.literal("candidate"),
			candidate: z.string().min(1).max(1600),
			sdpMid: z.string().max(64).nullable(),
			sdpMLineIndex: z.number().int().min(0).max(32).nullable(),
		})
		.refine(
			(candidate) =>
				candidate.sdpMid !== null || candidate.sdpMLineIndex !== null,
		),
	z.object({ type: z.literal("connected") }),
	z.object({ type: z.literal("heartbeat") }),
]);
export type CallSignal = z.infer<typeof callSignalSchema>;
const callEventSchema = callKeySchema.extend({ fromUserId: z.string().min(1) });
export const callInviteEventSchema = callEventSchema.extend({
	payload: callPeerSchema.extend({
		expiresAt: z.number().int().positive(),
		kind: callKindSchema.default("voice"),
	}),
});
export const callAcceptedEventSchema = callEventSchema;
export const callFinishedEventSchema = callEventSchema.extend({
	payload: z.object({ status: callStatusSchema }),
});
export const callSignalEventSchema = callEventSchema.extend({
	payload: callSignalSchema,
});
export type CallInvite = z.infer<typeof callInviteEventSchema>;
export type CallKey = z.infer<typeof callKeySchema>;

export function callTime(seconds: number) {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function callMessageLabel(
	status: CallStatus,
	duration = 0,
	kind: CallKind = "voice",
) {
	if (status === "declined") return `Declined ${kind} call`;
	if (status === "missed") return `Missed ${kind} call`;
	return `${kind === "video" ? "Video" : "Voice"} call • ${callTime(duration)}`;
}
