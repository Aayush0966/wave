import assert from "node:assert/strict";
import test from "node:test";
import { timelineDay } from "@wave/db/schemas/location-timeline";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
const { recordingDay, shouldRecordPoint } = await import(
	"../src/location-history"
);

test("today follows the sharer's midnight, including fractional offsets", () => {
	const before = new Date("2026-12-11T18:14:59Z");
	const after = new Date("2026-12-11T18:15:01Z");
	assert.equal(timelineDay("Asia/Kathmandu", before), "2026-12-11");
	assert.equal(timelineDay("Asia/Kathmandu", after), "2026-12-12");
	assert.equal(timelineDay("America/New_York", after), "2026-12-11");
});

test("delayed points from yesterday, before consent or in the future stay out of today's route", () => {
	const zone = "Asia/Kathmandu";
	const startedAt = new Date("2026-12-11T17:00:00Z");
	const now = new Date("2026-12-11T18:16:00Z");
	assert.equal(
		recordingDay(zone, startedAt, new Date("2026-12-11T18:14:59Z"), now),
		null,
	);
	assert.equal(
		recordingDay(zone, startedAt, new Date("2026-12-11T18:15:00Z"), now),
		"2026-12-12",
	);
	assert.equal(
		recordingDay(zone, now, new Date("2026-12-11T18:15:58Z"), now),
		null,
	);
	assert.equal(
		recordingDay(zone, startedAt, new Date("2026-12-11T18:16:01Z"), now),
		null,
	);
});

test("route sampling excludes coarse fixes and limits redundant points", () => {
	const fix = {
		latitude: 27,
		longitude: 85,
		sampledAt: new Date(0),
		accuracy: 18,
	};
	const later = { ...fix, sampledAt: new Date(120_000) };
	assert.equal(shouldRecordPoint(fix, null), true);
	assert.equal(shouldRecordPoint({ ...fix, accuracy: 151 }, null), false);
	assert.equal(shouldRecordPoint({ ...fix, accuracy: null }, null), false);
	assert.equal(shouldRecordPoint(later, fix), false);
	assert.equal(shouldRecordPoint({ ...later, latitude: 27.001 }, fix), true);
	assert.equal(
		shouldRecordPoint({ ...later, latitude: 27.001, accuracy: 145 }, fix),
		false,
	);
	assert.equal(
		shouldRecordPoint(
			{ ...fix, latitude: 28, sampledAt: new Date(119_999) },
			fix,
		),
		false,
	);
	assert.equal(
		shouldRecordPoint({ ...fix, sampledAt: new Date(900_000) }, fix),
		false,
	);
	assert.equal(shouldRecordPoint({ ...later, latitude: 27.00089 }, fix), false);
	assert.equal(shouldRecordPoint({ ...later, latitude: 27.00091 }, fix), true);
	assert.equal(
		shouldRecordPoint({ ...later, latitude: 27.003, accuracy: 51 }, fix),
		false,
	);
	assert.equal(
		shouldRecordPoint({ ...later, accuracy: Number.NaN }, null),
		false,
	);
});
