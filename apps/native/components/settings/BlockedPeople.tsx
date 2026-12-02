import { ActivityIndicator, View } from "react-native";
import Animated, {
	Easing,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

export default function BlockedPeople() {
	const { colors } = useTheme();
	const utils = trpc.useUtils();
	const query = trpc.chat.getBlockedUsers.useQuery();
	const unblock = trpc.chat.unblockUser.useMutation({
		onSuccess: () => {
			void utils.chat.getBlockedUsers.invalidate();
			void utils.chat.getUserChats.invalidate();
		},
		onError: () =>
			toast.error("Could not unblock this person. Please try again."),
	});
	if (query.isLoading)
		return (
			<View
				accessibilityRole="progressbar"
				className="mt-4 flex-row items-center gap-2"
			>
				<ActivityIndicator size="small" color={colors.muted} />
				<Text variant="caption" tone="muted">
					Loading blocked people…
				</Text>
			</View>
		);
	if (query.isError)
		return (
			<View
				accessibilityRole="alert"
				className="mt-3 flex-row items-center gap-2"
			>
				<Text variant="caption" tone="muted">
					Could not load blocked people.
				</Text>
				<Button
					label="Retry"
					variant="ghost"
					compact
					onPress={() => void query.refetch()}
				/>
			</View>
		);
	if (!query.data?.length)
		return (
			<Text variant="caption" tone="muted" className="mt-2">
				You haven't blocked anyone.
			</Text>
		);
	return (
		<View className="mt-2">
			{query.data.map((person) => (
				<Animated.View
					key={person.id}
					exiting={FadeOut.duration(160)}
					layout={LinearTransition.duration(180).easing(
						Easing.out(Easing.cubic),
					)}
				>
					<View className="flex-row items-center gap-3 py-3">
						<Avatar name={person.name} image={person.image} size="sm" />
						<View className="flex-1">
							<Text variant="label" numberOfLines={1}>
								{person.name}
							</Text>
							<Text variant="caption" tone="muted" numberOfLines={1}>
								@{person.username}
							</Text>
						</View>
						<Button
							label="Unblock"
							pendingLabel="Unblocking…"
							variant="secondary"
							compact
							pending={
								unblock.isPending && unblock.variables?.userId === person.id
							}
							disabled={unblock.isPending}
							onPress={() => unblock.mutate({ userId: person.id })}
						/>
					</View>
				</Animated.View>
			))}
		</View>
	);
}
