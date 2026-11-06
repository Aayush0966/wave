import type { Coordinates } from "./location-map";

const radians = Math.PI / 180;

/** What someone is doing, from their speed in meters per second. */
export function motionLabel(speed: number | null | undefined) {
	if (speed == null || speed < 0.6) return null;
	const kmh = Math.round(speed * 3.6);
	if (speed < 2.2) return { icon: "walk" as const, label: "Walking" };
	if (speed < 4.5)
		return { icon: "bicycle" as const, label: `Moving · ${kmh} km/h` };
	return { icon: "car" as const, label: `Driving · ${kmh} km/h` };
}

/** The point halfway along the great circle between two people. */
export function midpoint(a: Coordinates, b: Coordinates): Coordinates {
	const lat1 = a.latitude * radians;
	const lat2 = b.latitude * radians;
	const lng1 = a.longitude * radians;
	const dLng = (b.longitude - a.longitude) * radians;
	const bx = Math.cos(lat2) * Math.cos(dLng);
	const by = Math.cos(lat2) * Math.sin(dLng);
	const lat = Math.atan2(
		Math.sin(lat1) + Math.sin(lat2),
		Math.sqrt((Math.cos(lat1) + bx) ** 2 + by ** 2),
	);
	const lng = lng1 + Math.atan2(by, Math.cos(lat1) + bx);
	return {
		latitude: lat / radians,
		longitude: ((((lng / radians + 540) % 360) + 360) % 360) - 180,
	};
}

/** A live share older than this is probably stuck: phone off, no signal or battery saver. */
export const STALE_AFTER_MS = 15 * 60_000;

export function isPreciseFix(accuracy: number | null | undefined) {
	return accuracy != null && accuracy <= 150;
}

/** Rough travel time for the straight-line distance, so "20 min away" reads naturally. */
export function etaLabel(meters: number, speed: number | null | undefined) {
	const pace = speed && speed > 1 ? speed : meters > 3000 ? 8.3 : 1.35;
	const minutes = Math.max(1, Math.round(meters / pace / 60));
	const mode = pace > 4.5 ? "by car" : pace > 2.2 ? "by bike" : "on foot";
	return minutes >= 90
		? `~${Math.round(minutes / 60)} h ${mode}`
		: `~${minutes} min ${mode}`;
}

export function formatAddress(
	place: import("expo-location").LocationGeocodedAddress | undefined,
) {
	if (!place) return "";
	const parts = [
		place.street || place.district || place.name,
		place.city || place.subregion || place.region,
	]
		.map((part) => part?.trim())
		.filter((part): part is string => !!part);
	return [...new Set(parts)].join(", ");
}
