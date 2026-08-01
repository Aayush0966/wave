import assert from "node:assert/strict";
import test from "node:test";
import { messageActionPresentation } from "../lib/message-action-mode.ts";

test("an outgoing unsend never switches back to the delete options during its realtime echo or dismissal", () => {
	for (const nowUnsent of [false, true])
		assert.equal(
			messageActionPresentation("unsending", false, nowUnsent),
			"unsending",
		);
});

test("a remote unsend dismisses an open menu, but a deliberately opened tombstone can still be hidden", () => {
	for (const mode of ["main", "delete"])
		assert.equal(messageActionPresentation(mode, false, true), "dismiss");
	assert.equal(messageActionPresentation("delete", true, true), "delete");
	// A failed mutation can restore the choices if the message was never removed.
	assert.equal(messageActionPresentation("delete", false, false), "delete");
});
