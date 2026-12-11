import assert from "node:assert/strict";
import test from "node:test";
import { isPreciseFix } from "../lib/location-format.ts";
import {
	distanceMiles,
	formatDistance,
	formatRelativeTime,
	mapHeight,
	mapViewport,
} from "../lib/location-map.ts";

const point = (latitude, longitude) => ({ latitude, longitude });

test("distance uses miles and takes the short path across the antimeridian", () => {
	assert.equal(distanceMiles(point(0, 0), point(0, 0)), 0);
	assert.ok(Math.abs(distanceMiles(point(0, 0), point(0, 1)) - 69.09) < 0.02);
	assert.ok(
		Math.abs(distanceMiles(point(0, 179.9), point(0, -179.9)) - 13.82) < 0.02,
	);
});

test("map fits both pins and wraps the visible tile columns", () => {
	const view = mapViewport([point(27, 179.9), point(28, -179.9)], 320);
	assert.equal(view.pins.length, 2);
	for (const pin of view.pins) {
		assert.ok(pin.x > 0 && pin.x < 320);
		assert.ok(pin.y > 0 && pin.y < mapHeight);
	}
	for (const tile of view.tiles) {
		const [, zoom, x, y] = /\/(\d+)\/(\d+)\/(\d+)\.png$/
			.exec(tile.uri)
			.map(Number);
		assert.ok(x < 2 ** zoom && y < 2 ** zoom);
	}
	assert.ok(Math.abs(view.pins[0].x - view.pins[1].x) < 100);
});

test("map fits widely separated locations and supports a single pin", () => {
	const viewport = mapViewport([point(89, 0), point(-89, 179)], 320);
	assert.ok(viewport.tilePixels < 256);
	assert.ok(viewport.pins.every(({ y }) => y > 0 && y < mapHeight - 20));
	const single = mapViewport([point(0, 0)], 320);
	assert.deepEqual(single.pins, [
		{ x: 160, y: Math.round((mapHeight - 20) / 2) },
	]);
});

test("map supports interactive zoom and pan overrides", () => {
	const base = mapViewport([point(27.7172, 85.324)], 320);
	const zoomed = mapViewport([point(27.7172, 85.324)], 320, {
		zoomDelta: 1,
		panX: 40,
		panY: -20,
	});
	assert.equal(base.zoom, 16);
	assert.equal(zoomed.zoom, 17);
	assert.equal(zoomed.pins[0].x, base.pins[0].x + 40);
	assert.equal(zoomed.pins[0].y, base.pins[0].y - 20);
});

test("a route viewport fits intermediate points across the antimeridian", () => {
	const points = [point(27, 179.9), point(28, -179.9), point(27, 179.95)];
	const view = mapViewport([], 320, { fitPoints: points, height: 232 });
	assert.equal(view.pins.length, 0);
	const pixels = points.map(view.toPixel);
	assert.ok(pixels.every(({ x, y }) => x > 0 && x < 320 && y > 0 && y < 232));
	assert.ok(Math.abs(pixels[0].x - pixels[1].x) < 100);
	assert.ok(pixels[1].y < pixels[0].y - 65);
});

test("distance and relative time formatting are readable", () => {
	assert.deepEqual(formatDistance(0.1), {
		primary: "161 m apart",
		secondary: "0.1 mi",
	});
	assert.deepEqual(formatDistance(1), {
		primary: "1.6 km apart",
		secondary: "1 mi",
	});
	const now = Date.UTC(2026, 0, 1, 12, 0, 0);
	assert.equal(
		formatRelativeTime(new Date(now - 5_000).toISOString(), now),
		"Just now",
	);
	assert.equal(
		formatRelativeTime(new Date(now - 180_000).toISOString(), now),
		"3m ago",
	);
});

test("a 14 m fix can support distance estimates while a 2 km or unknown fix cannot", () => {
	assert.equal(isPreciseFix(14), true);
	assert.equal(isPreciseFix(2000), false);
	assert.equal(isPreciseFix(null), false);
});
