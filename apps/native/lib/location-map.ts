export type Coordinates = { latitude: number; longitude: number };
export const mapHeight = 264;
export const tileSize = 256;
export const minMapZoom = 2;
export const maxAutoZoom = 16;
export const maxMapZoom = 18;
const radians = Math.PI / 180;
const maxLatitude = Math.atan(Math.sinh(Math.PI)) / radians;
const numberFormat = new Intl.NumberFormat(undefined, {
	maximumFractionDigits: 1,
});

export function distanceMiles(a: Coordinates, b: Coordinates) {
	const latitude = (b.latitude - a.latitude) * radians;
	const longitude = (b.longitude - a.longitude) * radians;
	const h =
		Math.sin(latitude / 2) ** 2 +
		Math.cos(a.latitude * radians) *
			Math.cos(b.latitude * radians) *
			Math.sin(longitude / 2) ** 2;
	return 2 * 3958.76 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function formatDistance(miles: number) {
	const km = miles * 1.609344;
	const meters = km * 1000;
	const primary =
		meters < 1000
			? `${Math.max(1, Math.round(meters))} m apart`
			: `${numberFormat.format(km)} km apart`;
	const secondary =
		miles > 0 && miles < 0.1
			? `${Math.round(miles * 5280)} ft`
			: `${numberFormat.format(miles)} mi`;
	return { primary, secondary };
}

export function formatRelativeTime(iso: string, now = Date.now()) {
	const ts = Date.parse(iso);
	if (!Number.isFinite(ts)) return "";
	const diffSeconds = Math.max(0, Math.round((now - ts) / 1000));
	if (diffSeconds < 30) return "Just now";
	const minutes = Math.round(diffSeconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.round(hours / 24);
	return `${days}d ago`;
}

function project({ latitude, longitude }: Coordinates) {
	const angle =
		Math.max(-maxLatitude, Math.min(maxLatitude, latitude)) * radians;
	return {
		x: (longitude + 180) / 360,
		y: (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2,
	};
}

export type MapViewportOptions = {
	zoomDelta?: number;
	panX?: number;
	panY?: number;
	/** Map height in pixels; defaults to the live-location map. */
	height?: number;
	fitPoints?: Coordinates[];
};

export function mapViewport(
	points: Coordinates[],
	width: number,
	options: MapViewportOptions = {},
) {
	const viewHeight = options.height ?? mapHeight;
	const projected = (options.fitPoints ?? points).map(project);
	const first = projected[0];
	if (!first || width <= 0) return null;
	// Unwrap around the first point so short routes across the date line stay short.
	const xs = projected.map(({ x }) => x - Math.round(x - first.x));
	const ys = projected.map(({ y }) => y);
	const west = Math.min(...xs);
	const east = Math.max(...xs);
	const north = Math.min(...ys);
	const south = Math.max(...ys);
	const horizontal = Math.max(1, width - 56) / ((east - west) * tileSize);
	const vertical = Math.max(1, viewHeight - 84) / ((south - north) * tileSize);
	const fit = Math.min(horizontal, vertical);
	const baseZoom = Math.max(
		0,
		Math.min(maxAutoZoom, Math.floor(Math.log2(fit))),
	);
	const zoomDelta = options.zoomDelta ?? 0;
	const zoom =
		zoomDelta === 0
			? baseZoom
			: Math.max(minMapZoom, Math.min(maxMapZoom, baseZoom + zoomDelta));
	const tilesAcross = 2 ** zoom;
	const tilePixels = zoom === baseZoom && fit < 1 ? tileSize * fit : tileSize;
	const world = tilePixels * tilesAcross;
	const left = ((west + east) / 2) * world - width / 2 - (options.panX ?? 0);
	const top =
		((north + south) / 2) * world - (viewHeight - 20) / 2 - (options.panY ?? 0);
	const tiles = [];
	for (
		let col = Math.floor(left / tilePixels);
		col * tilePixels < left + width;
		col++
	) {
		for (
			let row = Math.max(0, Math.floor(top / tilePixels));
			row < tilesAcross && row * tilePixels < top + viewHeight;
			row++
		) {
			const wrappedCol = ((col % tilesAcross) + tilesAcross) % tilesAcross;
			tiles.push({
				key: `${zoom}/${col}/${row}`,
				uri: `https://tile.openstreetmap.org/${zoom}/${wrappedCol}/${row}.png`,
				left: col * tilePixels - left,
				top: row * tilePixels - top,
			});
		}
	}
	const centerX = (left + width / 2) / world;
	/** Where any coordinate lands on this map, taking the copy of the world nearest the center. */
	const toPixel = (point: Coordinates) => {
		const p = project(point);
		const px = p.x - Math.round(p.x - centerX);
		return { x: px * world - left, y: p.y * world - top };
	};
	/** How many pixels a distance in meters spans at this latitude and zoom. */
	const metersToPixels = (meters: number, latitude: number) =>
		(meters * world) /
		(2 * Math.PI * 6_378_137 * Math.max(0.01, Math.cos(latitude * radians)));
	return {
		toPixel,
		metersToPixels,
		pins: points.map(toPixel),
		tiles,
		tilePixels,
		zoom,
		baseZoom,
		canZoomIn: zoom < maxMapZoom,
		canZoomOut: zoom > minMapZoom,
	};
}
