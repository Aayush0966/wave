import assert from "node:assert/strict";
import test from "node:test";
import { createNavigationGuard } from "../lib/navigation-guard.ts";

test("rapid duplicate taps to the same destination are suppressed", () => {
	const guard = createNavigationGuard(700);
	assert.equal(guard.shouldNavigate("chat:1", 1000), true);
	assert.equal(guard.shouldNavigate("chat:1", 1150), false);
	assert.equal(guard.shouldNavigate("chat:1", 1699), false);
	assert.equal(guard.shouldNavigate("chat:1", 1700), true);
});

test("navigating to a different destination is allowed immediately", () => {
	const guard = createNavigationGuard(700);
	assert.equal(guard.shouldNavigate("chat:1", 1000), true);
	assert.equal(guard.shouldNavigate("chat:2", 1050), true);
	assert.equal(guard.shouldNavigate("chat:1", 1100), true);
});
