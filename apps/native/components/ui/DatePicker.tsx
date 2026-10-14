import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { Text } from "./Text";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const startOfDay = (date: Date) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Calendar grid with an optional time row. Days outside `min`/`max` cannot be picked. */
export function DatePicker({
	value,
	onChange,
	min,
	max,
	withTime = false,
	jumpToMonth = false,
	hasSelection = true,
}: {
	value: Date;
	onChange: (date: Date) => void;
	min?: Date;
	max?: Date;
	withTime?: boolean;
	jumpToMonth?: boolean;
	hasSelection?: boolean;
}) {
	const { colors } = useTheme();
	const [month, setMonth] = useState(
		() => new Date(value.getFullYear(), value.getMonth(), 1),
	);
	const [choosingMonth, setChoosingMonth] = useState(false);
	const [yearInput, setYearInput] = useState("");
	const days = useMemo(() => {
		const first = month.getDay();
		const count = new Date(
			month.getFullYear(),
			month.getMonth() + 1,
			0,
		).getDate();
		return [
			...Array.from({ length: first }, () => null),
			...Array.from(
				{ length: count },
				(_, index) =>
					new Date(month.getFullYear(), month.getMonth(), index + 1),
			),
		];
	}, [month]);
	const minDay = min ? startOfDay(min) : null;
	const maxDay = max ? startOfDay(max) : null;
	const allowed = (day: Date) =>
		(!minDay || day >= minDay) && (!maxDay || day <= maxDay);
	const today = startOfDay(new Date());
	const canGoBack =
		!minDay || new Date(month.getFullYear(), month.getMonth(), 0) >= minDay;
	const canGoForward =
		!maxDay || new Date(month.getFullYear(), month.getMonth() + 1, 1) <= maxDay;
	const shift = (delta: number) => {
		haptics.tap();
		setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
	};
	const pickDay = (day: Date) => {
		haptics.tap();
		const next = new Date(day);
		next.setHours(value.getHours(), value.getMinutes(), 0, 0);
		onChange(next);
	};
	const setTime = (hours: number, minutes: number) => {
		haptics.tap();
		const next = new Date(value);
		next.setHours(hours, minutes, 0, 0);
		onChange(next);
	};

	if (choosingMonth) {
		const year = Number(yearInput);
		const validYear = yearInput.length === 4 && year >= 1000;
		return (
			<View className="gap-2">
				<Text variant="label" tone="muted">
					Enter a year, then choose a month
				</Text>
				<TextInput
					accessibilityLabel="Year"
					value={yearInput}
					onChangeText={(text) => setYearInput(text.replace(/[^0-9]/g, ""))}
					keyboardType="number-pad"
					maxLength={4}
					selectTextOnFocus
					className="h-10 rounded-md border border-border px-3 font-sans text-foreground"
				/>
				<View className="flex-row flex-wrap">
					{Array.from({ length: 12 }, (_, index) => {
						const firstDay = new Date(year, index, 1);
						const lastDay = new Date(year, index + 1, 0);
						const enabled =
							validYear &&
							(!minDay || lastDay >= minDay) &&
							(!maxDay || firstDay <= maxDay);
						return (
							<Pressable
								key={index}
								accessibilityRole="button"
								disabled={!enabled}
								accessibilityState={{ disabled: !enabled }}
								onPress={() => {
									haptics.tap();
									setMonth(firstDay);
									setChoosingMonth(false);
								}}
								className="w-1/3 items-center rounded-md py-2 active:bg-raised"
								style={{ opacity: enabled ? 1 : 0.3 }}
							>
								<Text variant="label">
									{firstDay.toLocaleDateString([], { month: "short" })}
								</Text>
							</Pressable>
						);
					})}
				</View>
				<Pressable
					accessibilityRole="button"
					onPress={() => setChoosingMonth(false)}
					className="items-center py-2"
				>
					<Text variant="label" tone="accent">
						Back to calendar
					</Text>
				</Pressable>
			</View>
		);
	}

	return (
		<View className="gap-2">
			<View className="flex-row items-center justify-between">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Previous month"
					disabled={!canGoBack}
					onPress={() => shift(-1)}
					className="h-10 w-10 items-center justify-center rounded-full active:bg-raised"
					style={{ opacity: canGoBack ? 1 : 0.3 }}
				>
					<Ionicons name="chevron-back" size={20} color={colors.foreground} />
				</Pressable>
				<Animated.View
					key={month.toISOString()}
					entering={FadeIn.duration(160)}
				>
					{jumpToMonth ? (
						<Pressable
							accessibilityRole="button"
							accessibilityHint="Choose a month and year"
							onPress={() => {
								haptics.tap();
								setYearInput(String(month.getFullYear()));
								setChoosingMonth(true);
							}}
							className="flex-row items-center gap-2 py-2"
						>
							<Text variant="heading">
								{month.toLocaleDateString([], {
									month: "long",
									year: "numeric",
								})}
							</Text>
							<Ionicons
								name="chevron-down"
								size={16}
								color={colors.foreground}
							/>
						</Pressable>
					) : (
						<Text variant="heading" accessibilityRole="header">
							{month.toLocaleDateString([], { month: "long", year: "numeric" })}
						</Text>
					)}
				</Animated.View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Next month"
					disabled={!canGoForward}
					onPress={() => shift(1)}
					className="h-10 w-10 items-center justify-center rounded-full active:bg-raised"
					style={{ opacity: canGoForward ? 1 : 0.3 }}
				>
					<Ionicons
						name="chevron-forward"
						size={20}
						color={colors.foreground}
					/>
				</Pressable>
			</View>
			<View className="flex-row">
				{WEEKDAYS.map((day, index) => (
					<Text
						key={index}
						variant="meta"
						tone="subtle"
						className="flex-1 text-center"
					>
						{day}
					</Text>
				))}
			</View>
			<Animated.View
				key={month.toISOString()}
				entering={FadeIn.duration(180).easing(Easing.out(Easing.cubic))}
			>
				<View className="flex-row flex-wrap">
					{days.map((day, index) => {
						if (!day)
							return (
								<View
									key={`blank-${index}`}
									style={{ width: "14.28%", height: 42 }}
								/>
							);
						const selected =
							hasSelection && startOfDay(value).getTime() === day.getTime();
						const isToday = today.getTime() === day.getTime();
						const enabled = allowed(day);
						return (
							<Pressable
								key={day.toISOString()}
								accessibilityRole="button"
								accessibilityLabel={day.toLocaleDateString([], {
									weekday: "long",
									month: "long",
									day: "numeric",
								})}
								accessibilityState={{ selected, disabled: !enabled }}
								disabled={!enabled}
								onPress={() => pickDay(day)}
								style={{
									width: "14.28%",
									height: 42,
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								<View
									style={{
										width: 38,
										height: 38,
										borderRadius: 19,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: selected
											? colors.bubbleOwn
											: "transparent",
										borderWidth: isToday && !selected ? 1 : 0,
										borderColor: colors.accent,
										opacity: enabled ? 1 : 0.28,
									}}
								>
									<Text
										variant="label"
										style={
											selected
												? { color: colors.bubbleOwnForeground }
												: undefined
										}
									>
										{day.getDate()}
									</Text>
								</View>
							</Pressable>
						);
					})}
				</View>
			</Animated.View>
			{withTime && <TimeRow value={value} min={min} onChange={setTime} />}
		</View>
	);
}

/** Hours, then minutes in five-minute steps. Times already past today are skipped. */
function TimeRow({
	value,
	min,
	onChange,
}: {
	value: Date;
	min?: Date;
	onChange: (hours: number, minutes: number) => void;
}) {
	const { colors } = useTheme();
	const sameDayAsMin =
		!!min && startOfDay(min).getTime() === startOfDay(value).getTime();
	const hourAllowed = (hour: number) =>
		!sameDayAsMin ||
		!min ||
		hour > min.getHours() ||
		(hour === min.getHours() && min.getMinutes() < 55);
	const minuteAllowed = (minute: number) =>
		!sameDayAsMin ||
		!min ||
		value.getHours() > min.getHours() ||
		(value.getHours() === min.getHours() && minute > min.getMinutes());
	const chip = (
		label: string,
		selected: boolean,
		enabled: boolean,
		onPress: () => void,
	) => (
		<Pressable
			key={label}
			accessibilityRole="button"
			accessibilityState={{ selected, disabled: !enabled }}
			disabled={!enabled}
			onPress={onPress}
			className="mr-1.5 h-10 min-w-[48px] items-center justify-center rounded-full px-3"
			style={{
				backgroundColor: selected ? colors.bubbleOwn : colors.raised,
				opacity: enabled ? 1 : 0.3,
			}}
		>
			<Text
				variant="label"
				style={[
					{ fontVariant: ["tabular-nums"] },
					selected && { color: colors.bubbleOwnForeground },
				]}
			>
				{label}
			</Text>
		</Pressable>
	);
	const hourLabel = (hour: number) =>
		new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: "numeric" });
	return (
		<View className="gap-2 pt-1">
			<Text variant="label" tone="muted">
				Time ·{" "}
				{value.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
			</Text>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				{Array.from({ length: 24 }, (_, hour) =>
					chip(
						hourLabel(hour),
						value.getHours() === hour,
						hourAllowed(hour),
						() =>
							onChange(
								hour,
								sameDayAsMin && min && hour === min.getHours()
									? Math.min(55, Math.ceil((min.getMinutes() + 1) / 5) * 5)
									: value.getMinutes(),
							),
					),
				)}
			</ScrollView>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				{Array.from({ length: 12 }, (_, index) => index * 5).map((minute) =>
					chip(
						`:${String(minute).padStart(2, "0")}`,
						value.getMinutes() === minute,
						minuteAllowed(minute),
						() => onChange(value.getHours(), minute),
					),
				)}
			</ScrollView>
		</View>
	);
}
