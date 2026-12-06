import {
	type QuietHours,
	quietHoursSchema,
} from "@wave/db/schemas/quiet-hours";
import { create } from "@wave/state";
import { storage } from "./storage";

const key = "wave:quiet-hours";
export const useQuietHours = create<{ hours: QuietHours | null | undefined }>()(
	() => ({ hours: undefined }),
);
let loading: Promise<void> | undefined;

export function loadQuietHours() {
	loading ??= storage.get(key).then((value) => {
		let hours: QuietHours | null = null;
		if (value) {
			try {
				hours = quietHoursSchema.safeParse(JSON.parse(value)).data ?? null;
			} catch {
				// An invalid saved schedule falls back to default notification settings.
			}
		}
		useQuietHours.setState({ hours });
	});
	return loading;
}

export async function saveQuietHours(hours: QuietHours | null) {
	const saved = hours
		? await storage.set(key, JSON.stringify(hours))
		: await storage.remove(key);
	if (saved) useQuietHours.setState({ hours });
	return saved;
}
