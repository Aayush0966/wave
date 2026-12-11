import { metersBetween, prisma } from "@wave/db";
import { timelineDay } from "@wave/db/schemas/location-timeline";

export function validTimelineTimeZone(timeZone: string) {
	try {
		timelineDay(timeZone, new Date());
		return true;
	} catch {
		return false;
	}
}

export function recordingDay(
	timeZone: string,
	started: Date,
	sampledAt: Date,
	now: Date,
) {
	if (sampledAt < started || sampledAt > now) return null;
	const day = timelineDay(timeZone, now);
	return timelineDay(timeZone, sampledAt) === day ? day : null;
}

type TimedPoint = {
	latitude: number;
	longitude: number;
	sampledAt: Date;
};

export function shouldRecordPoint(
	next: TimedPoint & { accuracy?: number | null },
	last: TimedPoint | null,
) {
	if (next.accuracy == null || next.accuracy > 150) return false;
	if (!last) return true;
	const elapsed = next.sampledAt.getTime() - last.sampledAt.getTime();
	return (
		elapsed >= 120_000 &&
		(elapsed >= 15 * 60_000 ||
			metersBetween(last, next) >= Math.max(45, next.accuracy))
	);
}

export function sweepLocationHistory() {
	return prisma.liveLocationPoint.deleteMany({
		where: { sampledAt: { lt: new Date(Date.now() - 26 * 60 * 60_000) } },
	});
}
