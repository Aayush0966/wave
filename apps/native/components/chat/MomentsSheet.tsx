import Ionicons from "@expo/vector-icons/Ionicons";
import type { MomentKind } from "@wave/db/schemas/together.schemas";
import { countdownLabel, togetherInfo, upcomingMomentDate } from "@wave/state";
import { useState } from "react";
import {
	Pressable,
	ScrollView,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const COUNTDOWN_EMOJI = [
	"✈️",
	"🌹",
	"🍝",
	"🎂",
	"🎬",
	"🏖️",
	"🎁",
	"💍",
	"🎄",
	"🏔️",
];
const ANNIVERSARY_EMOJI = ["💚", "❤️", "💞", "💍", "🌙", "✨"];
const BIRTHDAY_EMOJI = ["🎂", "🎈", "🎉", "🎁", "🥳", "✨"];

type Draft = {
	id?: string;
	kind: MomentKind;
	title: string;
	emoji: string;
	date: Date | null;
};

const formatDate = (date: Date | string) =>
	new Date(date).toLocaleDateString([], {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
	});

/** Your anniversary and the dates you're both counting down to. */
export default function MomentsSheet({
	chatId,
	visible,
	onClose,
}: {
	chatId: string;
	visible: boolean;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const utils = trpc.useUtils();
	const moments = trpc.moment.list.useQuery({ chatId }, { enabled: visible });
	const [draft, setDraft] = useState<Draft | null>(null);
	const refresh = () => void utils.moment.list.invalidate({ chatId });
	const save = trpc.moment.save.useMutation({
		onSuccess: () => {
			haptics.send();
			setDraft(null);
			refresh();
		},
		onError: (error) => toast.error(error.message),
	});
	const remove = trpc.moment.remove.useMutation({
		onSuccess: () => {
			setDraft(null);
			refresh();
		},
		onError: (error) => toast.error(error.message),
	});
	const list = moments.data ?? [];
	const anniversary = list.find((item) => item.kind === "anniversary");
	const countdowns = list
		.filter((item) => item.kind === "countdown")
		.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
	const now = new Date();
	const birthdays = list
		.filter((item) => item.kind === "birthday")
		.map((item) => ({ item, upcoming: upcomingMomentDate(item, now) }))
		.sort(
			(a, b) =>
				(a.upcoming?.getTime() ?? Number.POSITIVE_INFINITY) -
					(b.upcoming?.getTime() ?? Number.POSITIVE_INFINITY) ||
				a.item.title.localeCompare(b.item.title),
		);
	const upcomingAnniversary =
		anniversary && upcomingMomentDate(anniversary, now);
	const saveDraft = () => {
		if (!draft?.date) return;
		save.mutate({
			chatId,
			id: draft.id,
			kind: draft.kind,
			title: draft.title.trim(),
			emoji: draft.emoji,
			date: draft.date.toISOString(),
		});
	};

	const row = (
		item: (typeof list)[number],
		subtitle: string,
		trailing?: string,
	) => (
		<Animated.View
			key={item.id}
			entering={FadeIn.duration(160)}
			exiting={FadeOut.duration(120)}
			layout={LinearTransition.duration(180)}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={[item.title, subtitle, trailing]
					.filter(Boolean)
					.join(", ")}
				accessibilityHint="Edit"
				onPress={() => {
					haptics.tap();
					setDraft({
						id: item.id,
						kind: item.kind,
						title: item.title,
						emoji: item.emoji,
						date: new Date(item.date),
					});
				}}
				className="flex-row items-center gap-3 rounded-2xl bg-raised px-3 py-3 active:opacity-70"
			>
				<View className="h-11 w-11 items-center justify-center rounded-full bg-surface">
					<Text style={{ fontSize: 22, lineHeight: 28 }}>{item.emoji}</Text>
				</View>
				<View className="flex-1">
					<Text variant="label" numberOfLines={1}>
						{item.title}
					</Text>
					<Text variant="caption" tone="muted">
						{subtitle}
					</Text>
				</View>
				{trailing && (
					<Text variant="meta" tone="accent">
						{trailing}
					</Text>
				)}
			</Pressable>
		</Animated.View>
	);

	return (
		<Sheet
			visible={visible}
			onClose={draft ? () => setDraft(null) : onClose}
			onClosed={() => setDraft(null)}
			title={draft ? (draft.id ? "Edit date" : "New date") : "Our dates"}
		>
			<ScrollView
				key={draft ? "editor" : "list"}
				style={{ maxHeight: height * (draft ? 0.59 : 0.74) }}
				contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				{draft ? (
					<MomentEditor draft={draft} onChange={setDraft} />
				) : (
					<>
						{anniversary ? (
							row(
								anniversary,
								`Since ${formatDate(anniversary.date)}`,
								upcomingAnniversary
									? `Anniversary · ${countdownLabel(upcomingAnniversary, now)}`
									: `${togetherInfo(anniversary.date, now).days.toLocaleString()} days`,
							)
						) : (
							<Pressable
								accessibilityRole="button"
								onPress={() => {
									haptics.tap();
									setDraft({
										kind: "anniversary",
										title: "Together",
										emoji: "💚",
										date: null,
									});
								}}
								className="flex-row items-center gap-3 rounded-2xl border border-border px-3 py-3 active:opacity-70"
							>
								<View className="h-11 w-11 items-center justify-center rounded-full bg-accent-soft">
									<Ionicons name="heart" size={20} color={colors.accentInk} />
								</View>
								<View className="flex-1">
									<Text variant="label">Add your anniversary</Text>
									<Text variant="caption" tone="muted">
										Count the days you've been together
									</Text>
								</View>
							</Pressable>
						)}
						{birthdays.map(({ item, upcoming }) =>
							row(
								item,
								new Date(item.date).toLocaleDateString([], {
									month: "long",
									day: "numeric",
								}),
								upcoming ? countdownLabel(upcoming, now) : undefined,
							),
						)}
						{countdowns.map((item) =>
							row(item, formatDate(item.date), countdownLabel(item.date, now)),
						)}
						{(["birthday", "countdown"] as const).map((kind) => (
							<Pressable
								key={kind}
								accessibilityRole="button"
								onPress={() => {
									haptics.tap();
									setDraft({
										kind,
										title: "",
										emoji: kind === "birthday" ? "🎂" : "✈️",
										date: null,
									});
								}}
								className="flex-row items-center gap-3 rounded-2xl border border-border px-3 py-3 active:opacity-70"
							>
								<View className="h-11 w-11 items-center justify-center rounded-full bg-raised">
									<Ionicons
										name={kind === "birthday" ? "gift-outline" : "add"}
										size={22}
										color={colors.foreground}
									/>
								</View>
								<View className="flex-1">
									<Text variant="label">
										{kind === "birthday"
											? "Add a birthday"
											: "Count down to something"}
									</Text>
									<Text variant="caption" tone="muted">
										{kind === "birthday"
											? "Repeats every year"
											: "A date, a trip, seeing each other again"}
									</Text>
								</View>
							</Pressable>
						))}
					</>
				)}
			</ScrollView>
			{draft && (
				<View className="gap-2 pt-2">
					<Button
						label={
							draft.id
								? "Save"
								: draft.kind === "anniversary"
									? "Start counting"
									: draft.kind === "birthday"
										? "Add birthday"
										: "Add countdown"
						}
						pending={save.isPending}
						disabled={!draft.date || !draft.title.trim() || remove.isPending}
						onPress={saveDraft}
					/>
					{draft.id && (
						<Button
							label="Remove"
							variant="danger"
							pending={remove.isPending}
							disabled={save.isPending}
							onPress={() => {
								if (draft.id) remove.mutate({ id: draft.id });
							}}
						/>
					)}
				</View>
			)}
		</Sheet>
	);
}

function MomentEditor({
	draft,
	onChange,
}: {
	draft: Draft;
	onChange: (draft: Draft) => void;
}) {
	const { colors } = useTheme();
	const anniversary = draft.kind === "anniversary";
	const today = new Date();
	const birthday = draft.kind === "birthday";
	const emoji = anniversary
		? ANNIVERSARY_EMOJI
		: birthday
			? BIRTHDAY_EMOJI
			: COUNTDOWN_EMOJI;
	const [calendarOpen, setCalendarOpen] = useState(false);
	const max = new Date(
		today.getFullYear() + (birthday ? 1 : 5),
		today.getMonth(),
		today.getDate(),
	);
	return (
		<Animated.View entering={FadeIn.duration(180)} className="gap-3">
			<View className="gap-1.5">
				<Text variant="label" tone="muted">
					{anniversary
						? "When did it start?"
						: birthday
							? "When is the birthday?"
							: "When is it?"}
				</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={
						draft.date ? `Date, ${formatDate(draft.date)}` : "Choose a date"
					}
					accessibilityState={{ expanded: calendarOpen }}
					onPress={() => setCalendarOpen((open) => !open)}
					className="flex-row items-center gap-3 rounded-md border border-border bg-surface px-4 py-3"
				>
					<Ionicons
						name="calendar-outline"
						size={20}
						color={colors.accentInk}
					/>
					<Text variant="label" className="flex-1">
						{draft.date ? formatDate(draft.date) : "Choose a date"}
					</Text>
					<Ionicons
						name={calendarOpen ? "chevron-up" : "chevron-down"}
						size={16}
						color={colors.subtle}
					/>
				</Pressable>
				{calendarOpen && (
					<DatePicker
						value={draft.date ?? today}
						hasSelection={draft.date !== null}
						jumpToMonth
						onChange={(date) => {
							onChange({ ...draft, date });
							setCalendarOpen(false);
						}}
						min={draft.kind === "countdown" ? today : undefined}
						max={anniversary ? today : max}
					/>
				)}
			</View>
			{!anniversary && (
				<View className="gap-1.5">
					<Text variant="label" tone="muted">
						{birthday ? "Whose birthday?" : "What are you counting down to?"}
					</Text>
					<TextInput
						accessibilityLabel="Name"
						value={draft.title}
						onChangeText={(title) => onChange({ ...draft, title })}
						placeholder={birthday ? "Alex’s birthday" : "Trip to Lisbon"}
						placeholderTextColor={colors.subtle}
						selectionColor={colors.accent}
						maxLength={60}
						className="h-[50px] rounded-md border border-border bg-surface px-4 font-sans text-base text-foreground"
					/>
				</View>
			)}
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				{emoji.map((item) => {
					const selected = item === draft.emoji;
					return (
						<Pressable
							key={item}
							accessibilityRole="radio"
							accessibilityLabel={item}
							accessibilityState={{ selected }}
							onPress={() => {
								haptics.tap();
								onChange({ ...draft, emoji: item });
							}}
							className="mr-1.5 h-11 w-11 items-center justify-center rounded-full"
							style={{
								backgroundColor: selected ? colors.accentSoft : colors.raised,
								borderWidth: selected ? 1.5 : 0,
								borderColor: colors.accent,
							}}
						>
							<Text style={{ fontSize: 21, lineHeight: 28 }}>{item}</Text>
						</Pressable>
					);
				})}
			</ScrollView>
		</Animated.View>
	);
}
