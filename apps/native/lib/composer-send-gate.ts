export function createComposerSendGate() {
	let draftSent = false;
	let lastSendAt = Number.NEGATIVE_INFINITY;
	return {
		resetDraft() {
			draftSent = false;
		},
		claim(action: "draft" | "emoji", now = Date.now()) {
			// The Send button animates into a quick emoji after a send.
			// Ignore a second tap during and immediately after that transition.
			if (action === "draft" ? draftSent : now - lastSendAt < 350) return false;
			if (action === "draft") draftSent = true;
			lastSendAt = now;
			return true;
		},
	};
}
