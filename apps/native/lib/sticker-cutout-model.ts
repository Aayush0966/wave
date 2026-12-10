export type StickerModelProbe =
	| "ready"
	| "installing"
	| "updating_services"
	| "needs_services"
	| "unsupported"
	| "setup_failed";

type Waiting = Extract<StickerModelProbe, "installing" | "updating_services">;
export type StickerModelState =
	| StickerModelProbe
	| "checking"
	| "setup_timeout";

function pause(ms: number, signal: AbortSignal): Promise<void> {
	if (signal.aborted) return Promise.resolve();
	return new Promise((resolve) => {
		function finish() {
			clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		}
		const timer = setTimeout(finish, ms);
		signal.addEventListener("abort", finish, { once: true });
	});
}

/** Poll only during a foreground sticker attempt. Native deduplicates the install request. */
export async function waitForStickerModel(
	probe: () => Promise<StickerModelProbe>,
	signal: AbortSignal,
	onWaiting: (state: Waiting) => void,
	retryDelays: readonly number[] = [800, 1400, 2200, 3200, 5000, 6000, 6000],
): Promise<StickerModelState | null> {
	let attempt = 0;
	const deadline = Date.now() + 30_000;
	while (!signal.aborted) {
		let status: StickerModelProbe;
		try {
			status = await probe();
		} catch {
			return signal.aborted ? null : "setup_failed";
		}
		if (signal.aborted) return null;
		if (status !== "installing" && status !== "updating_services")
			return status;
		const delay = retryDelays[attempt++];
		if (delay === undefined || Date.now() >= deadline) return "setup_timeout";
		onWaiting(status);
		await pause(Math.min(delay, Math.max(0, deadline - Date.now())), signal);
	}
	return null;
}

export type StickerCutoutResult =
	| { uri: string }
	| {
			uri: null;
			error:
				| "no_subject"
				| "unreadable"
				| "unsupported"
				| "model_timeout"
				| "failed";
	  };

/** ML Kit can briefly be unavailable even after installation reports ready. */
export async function runStickerCutout(
	segment: () => Promise<string>,
	signal: AbortSignal,
	discard: (uri: string) => void,
	onWaiting: () => void,
	retryDelays: readonly number[] = [700, 1600, 2500],
): Promise<StickerCutoutResult | null> {
	let attempt = 0;
	while (!signal.aborted) {
		try {
			const uri = await segment();
			if (signal.aborted) {
				discard(uri);
				return null;
			}
			return { uri };
		} catch (error) {
			if (signal.aborted) return null;
			const code =
				error && typeof error === "object" && "code" in error
					? error.code
					: null;
			if (code === "ERR_STICKER_MODEL_LOADING") {
				const delay = retryDelays[attempt++];
				if (delay !== undefined) {
					onWaiting();
					await pause(delay, signal);
					continue;
				}
				return { uri: null, error: "model_timeout" };
			}
			if (code === "ERR_STICKER_NO_SUBJECT")
				return { uri: null, error: "no_subject" };
			if (code === "ERR_STICKER_PHOTO_UNREADABLE")
				return { uri: null, error: "unreadable" };
			if (code === "ERR_STICKER_UNSUPPORTED")
				return { uri: null, error: "unsupported" };
			return { uri: null, error: "failed" };
		}
	}
	return null;
}
