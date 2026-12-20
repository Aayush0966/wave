import { metersBetween, prisma } from "@wave/db";
import {
	ROUTE_STEP_METERS,
	timelineDay,
} from "@wave/db/schemas/location-timeline";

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
	if (
		next.accuracy == null ||
		!Number.isFinite(next.accuracy) ||
		next.accuracy < 0 ||
		next.accuracy > ROUTE_STEP_METERS / 2
	)
		return false;
	if (!last) return true;
	const elapsed = next.sampledAt.getTime() - last.sampledAt.getTime();
	// A stationary device must never create a new stop on a timer.
	return elapsed >= 120_000 && metersBetween(last, next) >= ROUTE_STEP_METERS;
}

export function sweepLocationHistory() {
	return prisma.liveLocationPoint.deleteMany({
		where: { sampledAt: { lt: new Date(Date.now() - 26 * 60 * 60_000) } },
	});
}
