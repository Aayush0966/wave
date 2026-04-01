import { isEmojiMessage } from "@wave/db/schemas/message.schemas";

// ---------------------------------------------------------------------------
// Message effects: certain words fill the screen when the message arrives.
// ---------------------------------------------------------------------------

export const MESSAGE_EFFECTS = [
	"hearts",
	"confetti",
	"fireworks",
	"kisses",
	"stars",
	"sunrise",
	"snow",
] as const;
export type MessageEffect = (typeof MESSAGE_EFFECTS)[number];

export const effectNames: Record<MessageEffect, string> = {
	hearts: "Hearts",
	confetti: "Confetti",
	fireworks: "Fireworks",
	kisses: "Kisses",
	stars: "Starry night",
	sunrise: "Sunrise",
	snow: "Snowfall",
};

/** Phrases trigger anywhere in a message; emoji only when the message is nothing but emoji. */
const phraseTriggers: [RegExp, MessageEffect][] = [
	[/\bhappy\s+new\s+year\b/i, "fireworks"],
	[
		/\b(happy\s+(birthday|bday|b-day|anniversary)|hbd|congrats|congratulations)\b/i,
		"confetti",
	],
	[/\bmerry\s+(christmas|xmas)\b/i, "snow"],
	[/\b(mwah+|muah+|kiss(es)?\s+(you|u)|xoxo)\b/i, "kisses"],
	[
		/\b(i\s+love\s+(you|u)|love\s+(you|u)|love\s+ya|ily|luv\s+(you|u)|miss(ing)?\s+(you|u))\b/i,
		"hearts",
	],
	[/\b(good\s*night|gn|sweet\s+dreams|sleep\s+well)\b/i, "stars"],
	[/\b(good\s*morning|gm|rise\s+and\s+shine)\b/i, "sunrise"],
];
const emojiTriggers: [RegExp, MessageEffect][] = [
	[/🎆|🎇/u, "fireworks"],
	[/🎉|🥳|🎂|🎊/u, "confetti"],
	[/❄️|☃️|🎄/u, "snow"],
	[/😘|💋/u, "kisses"],
	[/❤️|💕|💖|💗|💓|💞|😍|🥰|💘/u, "hearts"],
	[/🌙|🌌|😴/u, "stars"],
	[/☀️|🌅|🌄/u, "sunrise"],
];

export function detectEffect(content?: string | null): MessageEffect | null {
	if (!content) return null;
	const text = content.trim();
	if (isEmojiMessage(text)) {
		for (const [pattern, effect] of emojiTriggers)
			if (pattern.test(text)) return effect;
		return null;
	}
	for (const [pattern, effect] of phraseTriggers)
		if (pattern.test(text)) return effect;
	return null;
}

// ---------------------------------------------------------------------------
// Memories: the same calendar day, months and years ago.
// ---------------------------------------------------------------------------

const MEMORY_OFFSETS = [
	{ months: 1, label: "A month ago today" },
	{ months: 2, label: "2 months ago today" },
	{ months: 3, label: "3 months ago today" },
	{ months: 6, label: "6 months ago today" },
	{ months: 12, label: "A year ago today" },
	{ months: 24, label: "2 years ago today" },
	{ months: 36, label: "3 years ago today" },
] as const;

/** Local-calendar day ranges, skipping days that do not exist (there is no 31 February). */
export function memoryRanges(now = new Date()) {
	return MEMORY_OFFSETS.flatMap(({ months, label }) => {
		const from = new Date(
			now.getFullYear(),
			now.getMonth() - months,
			now.getDate(),
		);
		if (from.getDate() !== now.getDate()) return [];
		const to = new Date(
			from.getFullYear(),
			from.getMonth(),
			from.getDate() + 1,
		);
		return [{ label, from: from.toISOString(), to: to.toISOString() }];
	});
}

/** The day the ranges were computed for, so a cached answer is dropped at midnight. */
export const memoryDayKey = (now = new Date()) =>
	`${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

// ---------------------------------------------------------------------------
// Presence: last seen, local time and how quickly someone usually replies.
// ---------------------------------------------------------------------------

const timeOfDay = (date: Date) =>
	date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const startOfDay = (date: Date) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** "just now", "5 min ago", "today at 9:41 PM", "yesterday at…", "Monday at…", "Dec 3 at…". */
export function formatLastSeen(value: Date | string, now = new Date()) {
	const at = new Date(value);
	const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const days = Math.round(
		(startOfDay(now).getTime() - startOfDay(at).getTime()) / 86_400_000,
	);
	if (days === 0) return `today at ${timeOfDay(at)}`;
	if (days === 1) return `yesterday at ${timeOfDay(at)}`;
	if (days < 7)
		return `${at.toLocaleDateString([], { weekday: "long" })} at ${timeOfDay(at)}`;
	return `${at.toLocaleDateString([], {
		month: "short",
		day: "numeric",
		...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }),
	})} at ${timeOfDay(at)}`;
}

/** "under a minute", "about 4 minutes", "about 2 hours". */
export function formatReplyTime(seconds: number) {
	if (seconds < 60) return "under a minute";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `about ${minutes} minute${minutes === 1 ? "" : "s"}`;
	const hours = Math.round(minutes / 60);
	return `about ${hours} hour${hours === 1 ? "" : "s"}`;
}

/** Their wall-clock time and how far ahead or behind you they are, or null if the zone is unknown. */
export function localTimeIn(
	timeZone: string | null | undefined,
	now = new Date(),
) {
	if (!timeZone) return null;
	try {
		const time = now.toLocaleTimeString([], {
			hour: "numeric",
			minute: "2-digit",
			timeZone,
		});
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone,
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			hourCycle: "h23",
		}).formatToParts(now);
		const part = (type: string) =>
			Number(parts.find((item) => item.type === type)?.value ?? 0);
		const theirs = Date.UTC(
			part("year"),
			part("month") - 1,
			part("day"),
			part("hour"),
			part("minute"),
		);
		const mine = Date.UTC(
			now.getFullYear(),
			now.getMonth(),
			now.getDate(),
			now.getHours(),
			now.getMinutes(),
		);
		const diffMinutes = Math.round((theirs - mine) / 60_000);
		const hours = Math.floor(Math.abs(diffMinutes) / 60);
		const minutes = Math.abs(diffMinutes) % 60;
		const span = `${hours ? `${hours}h` : ""}${minutes ? `${hours ? " " : ""}${minutes}m` : ""}`;
		return {
			time,
			difference:
				diffMinutes === 0
					? "same time as you"
					: `${span} ${diffMinutes > 0 ? "ahead of" : "behind"} you`,
			hour: part("hour"),
		};
	} catch {
		return null;
	}
}

// ---------------------------------------------------------------------------
// Moments: days together and countdowns.
// ---------------------------------------------------------------------------

/** Whole calendar days from one date to another, in local time. */
export function calendarDaysBetween(from: Date | string, to: Date | string) {
	return Math.round(
		(startOfDay(new Date(to)).getTime() -
			startOfDay(new Date(from)).getTime()) /
			86_400_000,
	);
}

/** Keep February 29 events on the last day of February in other years. */
function annualDate(date: Date, year: number) {
	const month = date.getMonth();
	const lastDay = new Date(year, month + 1, 0).getDate();
	return new Date(year, month, Math.min(date.getDate(), lastDay));
}

/** Returns the next occurrence when it is today or less than one calendar month away. */
export function upcomingMomentDate(
	moment: { kind: string; date: Date | string },
	now = new Date(),
) {
	const date = new Date(moment.date);
	const today = startOfDay(now);
	let target = date;
	if (moment.kind === "anniversary" || moment.kind === "birthday") {
		const firstYear =
			date.getFullYear() + (moment.kind === "anniversary" ? 1 : 0);
		const year = Math.max(today.getFullYear(), firstYear);
		target = annualDate(date, year);
		if (target < today) target = annualDate(date, year + 1);
	}
	const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
	const lastDay = new Date(
		today.getFullYear(),
		today.getMonth() + 2,
		0,
	).getDate();
	nextMonth.setDate(Math.min(today.getDate(), lastDay));
	return target >= today && target < nextMonth ? target : null;
}

/** How long two people have been together, and whether today is worth celebrating. */
export function togetherInfo(since: Date | string, now = new Date()) {
	const start = new Date(since);
	const days = calendarDaysBetween(start, now);
	const years = now.getFullYear() - start.getFullYear();
	const anniversary =
		days > 0 &&
		years > 0 &&
		calendarDaysBetween(annualDate(start, now.getFullYear()), now) === 0;
	const milestone = anniversary
		? `${years} year${years === 1 ? "" : "s"} together today`
		: days > 0 && days % 100 === 0
			? `Day ${days.toLocaleString()} together`
			: null;
	return { days, milestone };
}

/** "Today", "Tomorrow", "in 12 days", "in 5 hours", or how long ago it passed. */
export function countdownLabel(date: Date | string, now = new Date()) {
	const target = new Date(date);
	const days = calendarDaysBetween(now, target);
	if (days === 0) {
		const hours = Math.round((target.getTime() - now.getTime()) / 3_600_000);
		return hours > 1 ? `in ${hours} hours` : "Today";
	}
	if (days === 1) return "Tomorrow";
	if (days > 1) return `in ${days.toLocaleString()} days`;
	if (days === -1) return "Yesterday";
	return `${Math.abs(days).toLocaleString()} days ago`;
}

/** The next shared date still ahead, or today's. */
export function nextCountdown<T extends { kind: string; date: Date | string }>(
	moments: T[],
	now = new Date(),
) {
	return (
		moments
			.filter(
				(moment) =>
					moment.kind === "countdown" &&
					calendarDaysBetween(now, moment.date) >= 0,
			)
			.sort(
				(a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
			)[0] ?? null
	);
}
