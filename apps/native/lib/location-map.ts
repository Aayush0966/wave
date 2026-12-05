export type Coordinates = { latitude: number; longitude: number };
export const mapHeight = 224;
export const tileSize = 256;
const radians = Math.PI / 180;
const maxLatitude = Math.atan(Math.sinh(Math.PI)) / radians;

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

function project({ latitude, longitude }: Coordinates) {
	const angle =
		Math.max(-maxLatitude, Math.min(maxLatitude, latitude)) * radians;
	return {
		x: (longitude + 180) / 360,
		y: (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2,
	};
}

export function mapViewport(points: Coordinates[], width: number) {
	const [first, second] = points.map(project);
	if (!first || width <= 0) return null;
	// Fit the shorter span across the antimeridian and wrap the tile requests.
	const x = second ? second.x - Math.round(second.x - first.x) : first.x;
	const y = second?.y ?? first.y;
	const horizontal =
		Math.max(1, width - 48) / (Math.abs(x - first.x) * tileSize);
	const vertical = (mapHeight - 74) / (Math.abs(y - first.y) * tileSize);
	const fit = Math.min(horizontal, vertical);
	const zoom = Math.max(0, Math.min(14, Math.floor(Math.log2(fit))));
	const tilesAcross = 2 ** zoom;
	const tilePixels = tileSize * Math.min(1, fit);
	const world = tilePixels * tilesAcross;
	const left = ((first.x + x) / 2) * world - width / 2;
	const top = ((first.y + y) / 2) * world - (mapHeight - 20) / 2;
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
	return { pins, tiles, tilePixels };
}
