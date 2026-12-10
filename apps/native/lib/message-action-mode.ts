export type MessageActionMode = "main" | "delete" | "unsending";

/** Keep our pending deletion visible through the realtime echo and exit animation;
 * a deletion received from elsewhere instead invalidates the original menu. */
export function messageActionPresentation(
	mode: MessageActionMode,
	openedUnsent: boolean,
	nowUnsent: boolean,
) {
	return nowUnsent && !openedUnsent && mode !== "unsending" ? "dismiss" : mode;
}
