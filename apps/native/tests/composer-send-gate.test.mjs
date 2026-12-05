import assert from "node:assert/strict";
import { test } from "node:test";
import { createComposerSendGate } from "../lib/composer-send-gate.ts";

test("a rapid second tap cannot send the draft again or trigger the quick emoji", () => {
	const gate = createComposerSendGate();
	assert.equal(gate.claim("draft", 1_000), true);
	assert.equal(gate.claim("draft", 1_050), false);
	assert.equal(gate.claim("emoji", 1_200), false);
	assert.equal(gate.claim("emoji", 1_350), true);
	assert.equal(gate.claim("emoji", 1_400), false);
});

test("a new draft can send right away", () => {
	const gate = createComposerSendGate();
	assert.equal(gate.claim("draft", 1_000), true);
	gate.resetDraft();
	assert.equal(gate.claim("draft", 1_020), true);
});
