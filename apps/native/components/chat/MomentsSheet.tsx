import Ionicons from "@expo/vector-icons/Ionicons";
import type { MomentKind } from "@wave/db/schemas/together.schemas";
import { countdownLabel, togetherInfo } from "@wave/state";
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
const DAY_MS = 86_400_000;

type Draft = {
	id?: string;
	kind: MomentKind;
	title: string;
	emoji: string;
	date: Date;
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
				accessibilityLabel={`${item.title}, ${subtitle}`}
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
				style={{ maxHeight: height * 0.74 }}
				contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				{draft ? (
					<MomentEditor
						draft={draft}
						onChange={setDraft}
						pending={save.isPending || remove.isPending}
						onSave={() =>
							save.mutate({
								chatId,
								id: draft.id,
								kind: draft.kind,
								title: draft.title.trim(),
								emoji: draft.emoji,
								date: draft.date.toISOString(),
							})
						}
						onRemove={
							draft.id
								? () => remove.mutate({ id: draft.id as string })
								: undefined
						}
					/>
				) : (
					<>
						{anniversary ? (
							row(
								anniversary,
								`Since ${formatDate(anniversary.date)}`,
								`${togetherInfo(anniversary.date).days.toLocaleString()} days`,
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
										date: new Date(),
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
						{countdowns.map((item) =>
							row(item, formatDate(item.date), countdownLabel(item.date, now)),
						)}
						<Pressable
							accessibilityRole="button"
							onPress={() => {
								haptics.tap();
								setDraft({
									kind: "countdown",
									title: "",
									emoji: "✈️",
									date: new Date(now.getTime() + 7 * DAY_MS),
								});
							}}
							className="flex-row items-center gap-3 rounded-2xl border border-border px-3 py-3 active:opacity-70"
						>
							<View className="h-11 w-11 items-center justify-center rounded-full bg-raised">
								<Ionicons name="add" size={22} color={colors.foreground} />
							</View>
							<View className="flex-1">
								<Text variant="label">Count down to something</Text>
								<Text variant="caption" tone="muted">
									A date, a trip, seeing each other again
								</Text>
							</View>
						</Pressable>
					</>
				)}
			</ScrollView>
		</Sheet>
	);
}

function MomentEditor({
	draft,
	onChange,
	pending,
	onSave,
	onRemove,
}: {
	draft: Draft;
	onChange: (draft: Draft) => void;
	pending: boolean;
	onSave: () => void;
	onRemove?: () => void;
}) {
	const { colors } = useTheme();
	const anniversary = draft.kind === "anniversary";
	const today = new Date();
	const emoji = anniversary ? ANNIVERSARY_EMOJI : COUNTDOWN_EMOJI;
	return (
		<Animated.View entering={FadeIn.duration(180)} className="gap-3">
			{!anniversary && (
				<View className="gap-1.5">
					<Text variant="label" tone="muted">
						What are you counting down to?
					</Text>
					<TextInput
						accessibilityLabel="Name"
						value={draft.title}
						onChangeText={(title) => onChange({ ...draft, title })}
						placeholder="Trip to Lisbon"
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
			<Text variant="label" tone="muted">
				{anniversary ? "When did it start?" : "When is it?"}
			</Text>
			<DatePicker
				value={draft.date}
				onChange={(date) => onChange({ ...draft, date })}
				min={anniversary ? undefined : today}
				max={
					anniversary
						? today
						: new Date(
								today.getFullYear() + 5,
								today.getMonth(),
								today.getDate(),
							)
				}
			/>
			<Button
				label={
					draft.id ? "Save" : anniversary ? "Start counting" : "Add countdown"
				}
				pending={pending}
				disabled={!draft.title.trim()}
				onPress={onSave}
			/>
			{onRemove && (
				<Button
					label="Remove"
					variant="danger"
					disabled={pending}
					onPress={onRemove}
				/>
			)}
		</Animated.View>
	);
}
