import { metersBetween } from "@wave/db/schemas/location.schemas";
import { ROUTE_STEP_METERS } from "@wave/db/schemas/location-timeline";
import type { Coordinates } from "./location-map";

export type TrackPoint = Coordinates & { sampledAt: string };
type Place = Coordinates & {
	id: string;
	radius: number;
	emoji: string;
	name: string;
};
export const gapMs = 20 * 60_000;

// Older servers also returned stationary heartbeats. Always compare to
// the last accepted fix, so several short steps still add up to a trip.
export function routePoints(samples: TrackPoint[]) {
	const points: TrackPoint[] = [];
	for (const sample of samples) {
		const last = points.at(-1);
		if (!last || metersBetween(last, sample) >= ROUTE_STEP_METERS)
			points.push(sample);
	}
	return points;
}

export function namedPlace(point: Coordinates, places: Place[]) {
	let nearest: Place | undefined;
	let distance = Number.POSITIVE_INFINITY;
	for (const place of places) {
		const meters = metersBetween(place, point);
		if (meters <= place.radius && meters < distance) {
			nearest = place;
			distance = meters;
		}
	}
	return nearest;
}

export function routeKey(point: Coordinates) {
	return `${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`;
}

// Keep movement samples for the map. Summarize stops in the list using
// pauses in movement, saved places, and turning points on return trips.
export function routeLegs(points: TrackPoint[], places: Place[]) {
	const legs: { from: number; to: number; gap: boolean; meters: number }[] = [];
	const names = points.map((p) => namedPlace(p, places)?.id);
	let from = 0;
	let meters = 0;
	function finish(to: number, gap = false) {
		if (to <= from) return;
		legs.push({ from, to, gap, meters });
		from = to;
		meters = 0;
	}
	for (let i = 1; i < points.length; i++) {
		const prev = points[i - 1];
		const next = points[i];
		const origin = points[from];
		if (!prev || !next || !origin) continue;
		const interval = Date.parse(next.sampledAt) - Date.parse(prev.sampledAt);
		const delta = metersBetween(prev, next);
		if (interval > gapMs) {
			finish(i - 1);
			finish(i, true);
			continue;
		}
		if (
			interval >= 8 * 60_000 ||
			(names[i - 1] &&
				names[i - 1] !== names[i] &&
				names[i - 1] !== names[from]) ||
			(meters >= ROUTE_STEP_METERS &&
				metersBetween(next, origin) < ROUTE_STEP_METERS)
		)
			finish(i - 1);
		meters += delta;
	}
	finish(points.length - 1);
	return legs;
}
