export const ROUTE_STEP_METERS = 100;

export function timelineDay(timeZone: string, at: Date) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(at);
	const part = (type: "year" | "month" | "day") =>
		parts.find((entry) => entry.type === type)?.value;
	return `${part("year")}-${part("month")}-${part("day")}`;
}
