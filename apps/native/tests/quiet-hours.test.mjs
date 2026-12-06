import assert from "node:assert/strict";
import test from "node:test";
import {
	allowScheduledPush,
	quietHoursSchema,
} from "../../../packages/db/src/schemas/quiet-hours.ts";

test("quiet hours span midnight with an inclusive start and exclusive end", () => {
	const hours = { start: 1320, end: 420, timeZone: "Asia/Kathmandu" };
	for (const time of ["16:15", "19:00", "01:14"])
		assert.equal(
			allowScheduledPush(hours, new Date(`2026-12-07T${time}:00Z`)),
			false,
		);
	for (const time of ["01:15", "16:14"])
		assert.equal(
			allowScheduledPush(hours, new Date(`2026-12-07T${time}:00Z`)),
			true,
		);
});

test("daylight saving follows the saved timezone and an invalid schedule falls back", () => {
	const hours = { start: 9 * 60, end: 10 * 60, timeZone: "America/New_York" };
	assert.equal(
		allowScheduledPush(hours, new Date("2026-07-01T13:00:00Z")),
		false,
	);
	assert.equal(
		allowScheduledPush(hours, new Date("2026-12-01T13:00:00Z")),
		true,
	);
	assert.equal(
		quietHoursSchema.safeParse({ ...hours, end: hours.start }).success,
		false,
	);
	assert.equal(
		allowScheduledPush({ ...hours, timeZone: "Invalid/Zone" }),
		true,
	);
	assert.equal(allowScheduledPush(null), true);
});
