import { z } from "zod";

export const quietHoursSchema = z
	.object({
		start: z.number().int().min(0).max(1439),
		end: z.number().int().min(0).max(1439),
		timeZone: z
			.string()
			.max(100)
			.refine((zone) => {
				try {
					new Intl.DateTimeFormat("en", { timeZone: zone });
					return true;
				} catch {
					return false;
				}
			}),
	})
	.refine(({ start, end }) => start !== end);

export type QuietHours = z.infer<typeof quietHoursSchema>;

export function inQuietHours(hours: QuietHours, now: Date) {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: hours.timeZone,
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(now);
	const minutes =
		Number(parts.find(({ type }) => type === "hour")?.value) * 60 +
		Number(parts.find(({ type }) => type === "minute")?.value);
	return hours.start < hours.end
		? minutes >= hours.start && minutes < hours.end
		: minutes >= hours.start || minutes < hours.end;
}

export function allowScheduledPush(value: unknown, now = new Date()) {
	if (!value) return true;
	const hours = quietHoursSchema.safeParse(value);
	return !hours.success || !inQuietHours(hours.data, now);
}
