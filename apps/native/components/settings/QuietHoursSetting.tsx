import { quietHoursSchema } from "@wave/db/schemas/quiet-hours";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { saveQuietHours, useQuietHours } from "@/lib/quiet-hours";

function readTime(value: string) {
	const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
	return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

function formatTime(minutes: number) {
	return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export default function QuietHoursSetting() {
	const hours = useQuietHours((state) => state.hours);
	const [start, setStart] = useState("22:00");
	const [end, setEnd] = useState("07:00");
	const [pending, setPending] = useState(false);
	const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
	useEffect(() => {
		if (hours) {
			setStart(formatTime(hours.start));
			setEnd(formatTime(hours.end));
		}
	}, [hours]);

	const save = async (enabled: boolean) => {
		if (pending) return;
		const parsed = quietHoursSchema.safeParse({
			start: readTime(start),
			end: readTime(end),
			timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		});
		if (enabled && !parsed.success) {
			setFeedback({
				ok: false,
				message:
					"Enter two different times in 24-hour format, such as 22:00 and 07:00.",
			});
			return;
		}
		setPending(true);
		const saved = await saveQuietHours(
			enabled && parsed.success ? parsed.data : null,
		);
		setFeedback({
			ok: saved,
			message: saved
				? enabled
					? "Quiet hours saved."
					: "Quiet hours turned off."
				: "Couldn’t save quiet hours. Try again.",
		});
		setPending(false);
	};

	return (
		<View className="mt-5 gap-3">
			<Text variant="heading">Quiet hours</Text>
			<Text variant="caption" tone="muted">
				Pause push alerts on this device every day.
				{hours ? ` Quiet hours use ${hours.timeZone}.` : ""}
			</Text>
			<View className="flex-row gap-2">
				<View className="flex-1">
					<TextField
						label="Start (HH:mm)"
						value={start}
						onChangeText={setStart}
						maxLength={5}
					/>
				</View>
				<View className="flex-1">
					<TextField
						label="End (HH:mm)"
						value={end}
						onChangeText={setEnd}
						maxLength={5}
					/>
				</View>
			</View>
			<View className="flex-row flex-wrap gap-2">
				<Button
					label="Save quiet hours"
					compact
					pending={pending}
					disabled={hours === undefined}
					onPress={() => void save(true)}
				/>
				{hours && (
					<Button
						label="Turn off"
						compact
						variant="secondary"
						disabled={pending}
						onPress={() => void save(false)}
					/>
				)}
			</View>
			{feedback && (
				<Text
					variant="caption"
					tone={feedback.ok ? "accent" : "danger"}
					accessibilityLiveRegion="polite"
				>
					{feedback.message}
				</Text>
			)}
		</View>
	);
}
