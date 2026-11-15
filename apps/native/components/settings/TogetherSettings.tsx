import { Switch, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { usePreferencesStore } from "@/lib/appearance";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

function Row({
	title,
	description,
	value,
	disabled,
	onChange,
}: {
	title: string;
	description: string;
	value: boolean;
	disabled?: boolean;
	onChange: (value: boolean) => void;
}) {
	const { colors } = useTheme();
	return (
		<View className="flex-row items-center justify-between gap-4">
			<View className="flex-1">
				<Text variant="heading">{title}</Text>
				<Text variant="caption" tone="muted" className="mt-0.5">
					{description}
				</Text>
			</View>
			<Switch
				accessibilityLabel={title}
				value={value}
				disabled={disabled}
				onValueChange={(next) => {
					haptics.tap();
					onChange(next);
				}}
				trackColor={{ true: colors.bubbleOwn, false: colors.raised }}
				thumbColor="#FFFFFF"
				ios_backgroundColor={colors.raised}
			/>
		</View>
	);
}

/** Message effects on this device, and whether people can see when you were last around. */
export default function TogetherSettings() {
	const memories = usePreferencesStore((state) => state.memoriesEnabled);
	const setMemories = usePreferencesStore((state) => state.setMemoriesEnabled);
	const effects = usePreferencesStore((state) => state.effectsEnabled);
	const setEffects = usePreferencesStore((state) => state.setEffectsEnabled);
	const utils = trpc.useUtils();
	const me = trpc.user.me.useQuery();
	const visibility = trpc.presence.setVisibility.useMutation({
		onMutate: ({ showLastSeen }) => {
			utils.user.me.setData(undefined, (current) =>
				current ? { ...current, showLastSeen } : current,
			);
		},
		onError: (error) => {
			toast.error(error.message);
			void utils.user.me.invalidate();
		},
		onSettled: () => void utils.presence.get.invalidate(),
	});
	return (
		<View className="gap-5">
			<Row
				title="On this day"
				description="Show memories from past conversations in your chat list on this device."
				value={memories}
				onChange={setMemories}
			/>
			<Row
				title="Message effects"
				description="Play hearts, confetti and fireworks when a message says it. Double-tap any message to send a heart."
				value={effects}
				onChange={setEffects}
			/>
			<Row
				title="Last seen and online"
				description="Show when you're online, away or last seen, your local time and when you're in a chat. If you hide yours, you won't see anyone else's."
				value={me.data?.showLastSeen ?? true}
				disabled={!me.data || visibility.isPending}
				onChange={(showLastSeen) => visibility.mutate({ showLastSeen })}
			/>
		</View>
	);
}
