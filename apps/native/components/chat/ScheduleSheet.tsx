import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import type { IconName } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const scheduleLabel = (date: Date) =>
	`${date.toLocaleDateString([], {
		weekday: "short",
		month: "short",
		day: "numeric",
	})} at ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;

function quickChoices(now = new Date()) {
	const midnight = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() + 1,
	);
	const morning = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() + 1,
		9,
	);
	const inThree = new Date(now.getTime() + 3 * 3_600_000);
	inThree.setMinutes(Math.ceil(inThree.getMinutes() / 5) * 5, 0, 0);
	return [
		{
			icon: "moon-outline" as IconName,
			label: "At midnight",
			hint: "First thing on their special day",
			date: midnight,
		},
		{
			icon: "sunny-outline" as IconName,
			label: "Tomorrow morning",
			hint: scheduleLabel(morning),
			date: morning,
		},
		...(inThree.getDate() === now.getDate()
			? [
					{
						icon: "time-outline" as IconName,
						label: "Later today",
						hint: scheduleLabel(inThree),
						date: inThree,
					},
				]
			: []),
	];
}

/** Pick when a message goes out: a quick choice, or any minute in the next year. */
export function SchedulePicker({
	visible,
	title,
	initial,
	confirmLabel,
	pending,
	onConfirm,
	onClose,
}: {
	visible: boolean;
	title: string;
	initial?: Date;
	confirmLabel: (date: Date) => string;
	pending?: boolean;
	onConfirm: (date: Date) => void;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const [custom, setCustom] = useState(!!initial);
	const [date, setDate] = useState(
		() => initial ?? new Date(Date.now() + 60 * 60 * 1000),
	);
	const now = new Date();
	const min = new Date(now.getTime() + 60_000);
	return (
		<Sheet
			visible={visible}
			onClose={onClose}
			onClosed={() => {
				setCustom(!!initial);
				setDate(initial ?? new Date(Date.now() + 60 * 60 * 1000));
			}}
			title={title}
		>
			<ScrollView
				style={{ maxHeight: height * 0.72 }}
				contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
				showsVerticalScrollIndicator={false}
			>
				{!custom &&
					quickChoices(now).map((choice) => (
						<Pressable
							key={choice.label}
							accessibilityRole="button"
							accessibilityLabel={`${choice.label}, ${scheduleLabel(choice.date)}`}
							disabled={pending}
							onPress={() => {
								haptics.tap();
								onConfirm(choice.date);
							}}
							className="flex-row items-center gap-3 rounded-2xl bg-raised px-4 py-3.5 active:opacity-70"
						>
							<View className="h-10 w-10 items-center justify-center rounded-full bg-accent-soft">
								<Ionicons
									name={choice.icon}
									size={20}
									color={colors.accentInk}
								/>
							</View>
							<View className="flex-1">
								<Text variant="label">{choice.label}</Text>
								<Text variant="caption" tone="muted">
									{choice.hint}
								</Text>
							</View>
							<Ionicons
								name="chevron-forward"
								size={18}
								color={colors.subtle}
							/>
						</Pressable>
					))}
				{custom ? (
					<Animated.View
						entering={FadeIn.duration(180)}
						layout={LinearTransition.duration(180)}
						className="gap-3"
					>
						<DatePicker
							value={date}
							onChange={setDate}
							min={min}
							max={new Date(now.getTime() + YEAR_MS)}
							withTime
						/>
						<Button
							label={confirmLabel(date)}
							pending={pending}
							disabled={date.getTime() < min.getTime()}
							onPress={() => onConfirm(date)}
						/>
					</Animated.View>
				) : (
					<Animated.View exiting={FadeOut.duration(120)}>
						<Pressable
							accessibilityRole="button"
							onPress={() => {
								haptics.tap();
								setCustom(true);
							}}
							className="flex-row items-center gap-3 rounded-2xl border border-border px-4 py-3.5 active:opacity-70"
						>
							<View className="h-10 w-10 items-center justify-center rounded-full bg-raised">
								<Ionicons
									name="calendar-outline"
									size={20}
									color={colors.foreground}
								/>
							</View>
							<Text variant="label" className="flex-1">
								Pick a date and time
							</Text>
							<Ionicons
								name="chevron-forward"
								size={18}
								color={colors.subtle}
							/>
						</Pressable>
					</Animated.View>
				)}
			</ScrollView>
		</Sheet>
	);
}

/** Your messages waiting to go out in this conversation. */
export function ScheduledList({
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
	const list = trpc.schedule.list.useQuery({ chatId }, { enabled: visible });
	const [retiming, setRetiming] = useState<{ id: string; sendAt: Date } | null>(
		null,
	);
	const refresh = () => void utils.schedule.list.invalidate({ chatId });
	const sendNow = trpc.schedule.sendNow.useMutation({
		onSuccess: () => {
			haptics.send();
			refresh();
		},
		onError: (error) => toast.error(error.message),
	});
	const cancel = trpc.schedule.cancel.useMutation({
		onSuccess: refresh,
		onError: (error) => toast.error(error.message),
	});
	const update = trpc.schedule.update.useMutation({
		onSuccess: () => {
			setRetiming(null);
			refresh();
			toast.success("New time saved");
		},
		onError: (error) => toast.error(error.message),
	});
	const items = list.data ?? [];
	return (
		<>
			<Sheet visible={visible && !retiming} onClose={onClose} title="Scheduled">
				<ScrollView
					style={{ maxHeight: height * 0.6 }}
					contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
				>
					{items.length === 0 && !list.isLoading && (
						<Text variant="caption" tone="muted">
							Nothing scheduled. Long-press the send button to pick when a
							message goes out.
						</Text>
					)}
					{items.map((item) => {
						const sendAt = new Date(item.sendAt);
						return (
							<Animated.View
								key={item.id}
								entering={FadeIn.duration(160)}
								exiting={FadeOut.duration(140)}
								layout={LinearTransition.duration(180)}
								className="gap-2 rounded-2xl bg-raised p-3"
							>
								<View className="flex-row items-center gap-1.5">
									<Ionicons
										name="time-outline"
										size={14}
										color={colors.accentInk}
									/>
									<Text variant="meta" style={{ color: colors.accentInk }}>
										{scheduleLabel(sendAt)}
									</Text>
								</View>
								<Text variant="body" numberOfLines={4}>
									{item.content}
								</Text>
								<View className="flex-row gap-2">
									{[
										{
											label: "Send now",
											onPress: () => sendNow.mutate({ id: item.id }),
										},
										{
											label: "Change time",
											onPress: () => setRetiming({ id: item.id, sendAt }),
										},
										{
											label: "Delete",
											danger: true,
											onPress: () => cancel.mutate({ id: item.id }),
										},
									].map((action) => (
										<Pressable
											key={action.label}
											accessibilityRole="button"
											disabled={sendNow.isPending || cancel.isPending}
											onPress={action.onPress}
											className="h-9 justify-center rounded-full bg-surface px-3 active:opacity-70"
										>
											<Text
												variant="meta"
												tone={action.danger ? "danger" : "default"}
											>
												{action.label}
											</Text>
										</Pressable>
									))}
								</View>
							</Animated.View>
						);
					})}
				</ScrollView>
			</Sheet>
			{retiming && (
				<SchedulePicker
					visible
					title="Change time"
					initial={retiming.sendAt}
					pending={update.isPending}
					confirmLabel={(date) => `Move to ${scheduleLabel(date)}`}
					onConfirm={(date) =>
						update.mutate({ id: retiming.id, sendAt: date.toISOString() })
					}
					onClose={() => setRetiming(null)}
				/>
			)}
		</>
	);
}
