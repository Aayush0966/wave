import assert from "node:assert/strict";
import test from "node:test";
import {
	callAcceptedEventSchema,
	callFinishedEventSchema,
	callInviteEventSchema,
	callMessageLabel,
	callRingMs,
	callSignalEventSchema,
} from "../../../packages/db/src/schemas/call.schemas.ts";
import { useCallStore } from "../lib/call-store.ts";

const key = { callId: "f66d660f-9271-46a1-b4a6-4a2c540113c1", chatId: "chat" };
const fromUserId = "peer";
const event = { ...key, fromUserId };
const start = (direction) =>
	useCallStore.getState().start({
		...key,
		direction,
		peer: { id: fromUserId, name: "Sam", image: null },
	});
const active = () => useCallStore.getState().current;

test("invite rings, connects, goes active, and ends with duration", () => {
	assert.equal(start("out"), true);
	assert.equal(start("in"), false);
	assert.equal(active().status, "ringing");
	useCallStore.getState().connect(key.callId);
	assert.equal(active().status, "connecting");
	useCallStore.getState().activate(key.callId, 1_000);
	assert.equal(active().status, "active");
	useCallStore.getState().setAudio(key.callId, { muted: true, speaker: true });
	assert.equal(active().muted, true);
	assert.equal(active().speaker, true);
	useCallStore.getState().finish(key.callId, "answered", 155_999);
	assert.equal(active().status, "ended");
	assert.equal(active().result, "answered");
	assert.equal(
		callMessageLabel(active().result, active().duration),
		"Voice call • 2:34",
	);
	useCallStore.getState().reset(key.callId);
	assert.equal(active(), null);
});

test("timeout ends ringing as missed and late acceptance leaves the call ended", () => {
	assert.equal(callRingMs, 30_000);
	start("out");
	useCallStore.getState().finish(key.callId, "missed", callRingMs);
	useCallStore.getState().connect(key.callId);
	useCallStore.getState().activate(key.callId, callRingMs + 1);
	assert.equal(active().status, "ended");
	assert.equal(active().duration, 0);
	assert.equal(callMessageLabel(active().result), "Missed voice call");
	useCallStore.getState().reset(key.callId);
});

test("declining a ringing call leaves it ended with a declined result", () => {
	start("in");
	useCallStore.getState().finish(key.callId, "declined");
	assert.equal(active().status, "ended");
	assert.equal(callMessageLabel(active().result), "Declined voice call");
	useCallStore.getState().reset(key.callId);
});

test("call events require a call, conversation, sender, and the right payload", () => {
	assert.equal(
		callInviteEventSchema.safeParse({
			...event,
			payload: { name: "Sam", image: null, expiresAt: 30_000 },
		}).success,
		true,
	);
	assert.equal(callInviteEventSchema.safeParse(event).success, false);
	assert.equal(callAcceptedEventSchema.safeParse(event).success, true);
	assert.equal(
		callAcceptedEventSchema.safeParse({ ...event, callId: "bad-id" }).success,
		false,
	);
	assert.equal(
		callFinishedEventSchema.safeParse({
			...event,
			payload: { status: "declined" },
		}).success,
		true,
	);
	assert.equal(
		callFinishedEventSchema.safeParse({
			...event,
			payload: { status: "ringing" },
		}).success,
		false,
	);
});

test("signal events accept bounded SDP and ICE shapes", () => {
	const valid = (payload) =>
		callSignalEventSchema.safeParse({ ...event, payload }).success;
	assert.equal(valid({ type: "offer", sdp: "v=0" }), true);
	assert.equal(valid({ type: "answer", sdp: "v=0" }), true);
	assert.equal(
		valid({
			type: "candidate",
			candidate: "candidate:0",
			sdpMid: null,
			sdpMLineIndex: 0,
		}),
		true,
	);
	assert.equal(
		valid({
			type: "candidate",
			candidate: "candidate:0",
			sdpMid: null,
			sdpMLineIndex: null,
		}),
		false,
	);
	assert.equal(valid({ type: "offer", sdp: "x".repeat(8001) }), false);
	assert.equal(valid({ type: "answer", sdp: 1 }), false);
	assert.equal(valid({ type: "unknown" }), false);
});
