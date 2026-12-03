import assert from "node:assert/strict";
import test from "node:test";
import { isNewerVersionCode } from "../lib/native-update-version.ts";

test("compares Android version codes numerically", () => {
	assert.equal(isNewerVersionCode(10, "9"), true);
	assert.equal(isNewerVersionCode(10, "10"), false);
	assert.equal(isNewerVersionCode(9, "10"), false);
});

test("ignores missing or invalid Android version codes", () => {
	for (const installed of [null, "", "0", "1.0.1", "2x", "9007199254740992"])
		assert.equal(isNewerVersionCode(10, installed), false);
	for (const available of [
		0,
		1.5,
		Number.NaN,
		Number.POSITIVE_INFINITY,
		Number.MAX_SAFE_INTEGER + 1,
	])
		assert.equal(isNewerVersionCode(available, "1"), false);
});
