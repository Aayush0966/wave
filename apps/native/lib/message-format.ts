import type { MessageFull } from "@wave/db";

export const isUnsent = (message: Pick<MessageFull, "deletedBy">) =>
	message.deletedBy.some((deleted) => deleted.deleteType === "EVERYONE");

export const mediaLabel = (messageType: MessageFull["messageType"]) =>
	messageType === "IMAGE" ? "Photo" : messageType === "VIDEO" ? "Video" : "";

export const formatTime = (date: Date | string) =>
	new Date(date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const dayKey = (date: Date) =>
	`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

export const sameDay = (a: Date | string, b: Date | string) =>
	dayKey(new Date(a)) === dayKey(new Date(b));

export function formatDay(date: Date | string, now = new Date()) {
	const value = new Date(date);
	if (sameDay(value, now)) return "Today";
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	if (sameDay(value, yesterday)) return "Yesterday";
	return value.toLocaleDateString([], {
		weekday: "short",
		month: "short",
		day: "numeric",
		...(value.getFullYear() !== now.getFullYear() && { year: "numeric" }),
	});
}

/** Consecutive messages from one sender within five minutes on the same day share a visual group. */
export function groupsWith(
	a: MessageFull | undefined,
	b: MessageFull | undefined,
) {
	return (
		!!a &&
		!!b &&
		a.senderId === b.senderId &&
		sameDay(a.createdAt, b.createdAt) &&
		Math.abs(
			new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
		) <
			5 * 60_000
	);
}
