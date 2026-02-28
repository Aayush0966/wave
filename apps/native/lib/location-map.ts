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
};

export function mapViewport(
	points: Coordinates[],
	width: number,
	options: MapViewportOptions = {},
) {
	const [first, second] = points.map(project);
	if (!first || width <= 0) return null;
	// Fit the shorter span across the antimeridian and wrap the tile requests.
	const x = second ? second.x - Math.round(second.x - first.x) : first.x;
	const y = second?.y ?? first.y;
	const horizontal =
		Math.max(1, width - 56) / (Math.abs(x - first.x) * tileSize);
	const vertical = (mapHeight - 84) / (Math.abs(y - first.y) * tileSize);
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
	const left = ((first.x + x) / 2) * world - width / 2 - (options.panX ?? 0);
	const top =
		((first.y + y) / 2) * world - (mapHeight - 20) / 2 - (options.panY ?? 0);
	const pins = (second ? [first, { x, y }] : [first]).map((p) => ({
		x: p.x * world - left,
		y: p.y * world - top,
	}));
	const tiles = [];
	for (
		let col = Math.floor(left / tilePixels);
		col * tilePixels < left + width;
		col++
	) {
		for (
			let row = Math.max(0, Math.floor(top / tilePixels));
			row < tilesAcross && row * tilePixels < top + mapHeight;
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
	return {
		pins,
		tiles,
		tilePixels,
		zoom,
		baseZoom,
		canZoomIn: zoom < maxMapZoom,
		canZoomOut: zoom > minMapZoom,
	};
}
