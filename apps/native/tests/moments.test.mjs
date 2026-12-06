import assert from "node:assert/strict";
import test from "node:test";
import {
	countdownLabel,
	togetherInfo,
	upcomingMomentDate,
} from "../../../packages/state/src/together.ts";

test("an anniversary counts down to the next year after its date passes", () => {
	const anniversary = { kind: "anniversary", date: new Date(2020, 0, 5) };
	const now = new Date(2026, 11, 28);
	const target = upcomingMomentDate(anniversary, now);

	assert.deepEqual(target, new Date(2027, 0, 5));
	assert.equal(countdownLabel(target, now), "in 8 days");
	assert.equal(upcomingMomentDate(anniversary, new Date(2026, 0, 6)), null);
});

test("the original relationship start date does not trigger an anniversary", () => {
	const now = new Date(2026, 11, 6);
	assert.equal(
		upcomingMomentDate({ kind: "anniversary", date: now }, now),
		null,
	);
});

test("leap-day birthdays and anniversaries occur on February 28 in non-leap years", () => {
	const date = new Date(2020, 1, 29);
	const now = new Date(2027, 1, 28, 16);

	for (const kind of ["anniversary", "birthday"]) {
		assert.deepEqual(
			upcomingMomentDate({ kind, date }, now),
			new Date(2027, 1, 28),
		);
	}
	assert.equal(togetherInfo(date, now).milestone, "7 years together today");
	assert.deepEqual(
		upcomingMomentDate({ kind: "birthday", date }, new Date(2028, 1, 28)),
		new Date(2028, 1, 29),
	);
});

test("the upcoming window excludes dates a calendar month away and past one-off dates", () => {
	const now = new Date(2027, 0, 31, 12);
	const moment = (day) => ({
		kind: "countdown",
		date: new Date(2027, 1, day, 16),
	});

	assert.deepEqual(upcomingMomentDate(moment(27), now), moment(27).date);
	assert.equal(upcomingMomentDate(moment(28), now), null);
	assert.equal(upcomingMomentDate(moment(-2), now), null);
	assert.deepEqual(upcomingMomentDate(moment(0), now), moment(0).date);
});
