import { z } from "zod";

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

export const MAX_PLACES_PER_CHAT = 20;
export const PLACE_RADIUS = { min: 40, max: 2000, default: 120 } as const;
/** Leaving needs this much margin past the edge, so GPS jitter at the boundary doesn't flap. */
export const PLACE_EXIT_MARGIN = 40;

export const savePlaceSchema = z.object({
	chatId: z.string().min(1),
	id: z.string().min(1).optional(),
	name: z.string().trim().min(1, "Give the place a name").max(40),
	emoji: z.string().trim().min(1).max(16),
	latitude,
	longitude,
	radius: z.number().int().min(PLACE_RADIUS.min).max(PLACE_RADIUS.max),
	alerts: z.boolean(),
});
export const removePlaceSchema = z.object({ id: z.string().min(1) });

export const sendLocationSchema = z.object({
	chatId: z.string().min(1),
	clientMessageId: z.string().uuid(),
	latitude,
	longitude,
	accuracy: z.number().min(0).max(100_000).nullable().optional(),
	label: z.string().trim().max(120).optional(),
	replyToId: z.string().min(1).optional(),
});

export type LocationPin = {
	latitude: number;
	longitude: number;
	/** Meters of uncertainty, when known. */
	accuracy: number | null;
};

/**
 * A LOCATION message keeps its pin as an RFC 5870 `geo:` URI in its attachment,
 * and a readable label ("Near Thamel, Kathmandu") as its content, so previews stay readable.
 */
export const locationUri = ({ latitude, longitude, accuracy }: LocationPin) =>
	`geo:${latitude.toFixed(6)},${longitude.toFixed(6)}${
		accuracy != null && Number.isFinite(accuracy)
			? `;u=${Math.round(accuracy)}`
			: ""
	}`;

export function parseLocationUri(
	uri: string | null | undefined,
): LocationPin | null {
	const match = uri?.match(
		/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:;u=(\d+(?:\.\d+)?))?$/,
	);
	if (!match) return null;
	const latitude = Number(match[1]);
	const longitude = Number(match[2]);
	if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
	return {
		latitude,
		longitude,
		accuracy: match[3] ? Number(match[3]) : null,
	};
}

/** Great-circle distance in meters. */
export function metersBetween(
	a: { latitude: number; longitude: number },
	b: { latitude: number; longitude: number },
) {
	const radians = Math.PI / 180;
	const dLat = (b.latitude - a.latitude) * radians;
	const dLng = (b.longitude - a.longitude) * radians;
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(a.latitude * radians) *
			Math.cos(b.latitude * radians) *
			Math.sin(dLng / 2) ** 2;
	return 2 * 6_371_008.8 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

/**
 * Which place a fix is in, keeping the current one until the fix is clearly outside it.
 * A fix too blurry to tell keeps whatever was known before.
 */
export function placeForFix<
	P extends { id: string; latitude: number; longitude: number; radius: number },
>(
	places: P[],
	fix: { latitude: number; longitude: number; accuracy: number | null },
	currentPlaceId: string | null,
): string | null {
	const accuracy = fix.accuracy ?? 50;
	const current = places.find((place) => place.id === currentPlaceId);
	if (current) {
		const distance = metersBetween(current, fix);
		if (distance - accuracy <= current.radius + PLACE_EXIT_MARGIN)
			return current.id;
	}
	// Too blurry to say someone arrived anywhere new.
	if (accuracy > 250) return null;
	let best: { id: string; distance: number } | null = null;
	for (const place of places) {
		const distance = metersBetween(place, fix);
		if (
			distance <= place.radius + Math.min(accuracy, 60) &&
			(!best || distance < best.distance)
		)
			best = { id: place.id, distance };
	}
	return best?.id ?? null;
}
