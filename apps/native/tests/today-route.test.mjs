import assert from "node:assert/strict";
import test from "node:test";
import { namedPlace, routeLegs, routePoints } from "../lib/today-route.ts";

const fix = (meters, minutes) => ({
	latitude: 27 + meters / 111195,
	longitude: 85,
	sampledAt: new Date(minutes * 60000).toISOString(),
});
const home = { ...fix(0, 0), name: "Home", emoji: "🏡", radius: 60, id: "1" };
const shop = { ...fix(450, 0), name: "Shop", emoji: "🛍️", radius: 80, id: "2" };

test("stationary heartbeats and short movements are filtered against the last retained fix", () => {
	const samples = [
		fix(0, 0),
		fix(3, 15),
		fix(60, 30),
		fix(99, 45),
		fix(101, 48),
		fix(160, 53),
	];
	assert.deepEqual(routePoints(samples), [samples[0], samples[4]]);
	assert.deepEqual(routeLegs(routePoints(samples.slice(0, 4)), [home]), []);
});
test("a trip through a saved place and back preserves both directions", () => {
	const points = [fix(0, 0), fix(200, 2), fix(450, 4), fix(250, 6), fix(0, 8)];
	assert.deepEqual(
		routeLegs(points, [home, shop]).map(({ from, to }) => [from, to]),
		[
			[0, 2],
			[2, 4],
		],
	);
	assert.equal(namedPlace(points[2], [home, shop]), shop);
	assert.equal(namedPlace(points[1], [home, shop]), undefined);
});
test("long gaps are marked unknown and excluded from distance", () => {
	const legs = routeLegs(
		[fix(0, 0), fix(130, 2), fix(900, 40), fix(1050, 42)],
		[],
	);
	assert.deepEqual(
		legs.map(({ from, to, gap }) => [from, to, gap]),
		[
			[0, 1, false],
			[1, 2, true],
			[2, 3, false],
		],
	);
	assert.equal(legs[1].meters, 0);
});
