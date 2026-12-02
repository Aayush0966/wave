import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import PageContent from "@/components/dashboard/PageContent";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";

/** Answers one question: over the last week, did you mostly send or mostly receive? */
function Balance({ sent, received }: { sent: number; received: number }) {
	const { colors } = useTheme();
	const total = sent + received;
	const share = total ? sent / total : 0;
	const grow = useSharedValue(0);
	useEffect(() => {
		grow.value = withTiming(share, {
			duration: 700,
			easing: Easing.out(Easing.cubic),
		});
	}, [share, grow]);
	const bar = useAnimatedStyle(() => ({ flex: grow.value }));
	const rest = useAnimatedStyle(() => ({ flex: 1 - grow.value }));
	if (!total) return null;
	return (
		<View className="mt-5 gap-2">
			<Text variant="label" tone="muted">
				Messages you sent vs. received
			</Text>
			<View
				accessibilityRole="image"
				accessibilityLabel={`${Math.round(share * 100)} percent of messages were sent by you`}
				className="h-3 flex-row gap-1 overflow-hidden rounded-full"
			>
				<Animated.View
					style={[{ backgroundColor: colors.bubbleOwn, borderRadius: 6 }, bar]}
				/>
				<Animated.View
					style={[{ backgroundColor: colors.border, borderRadius: 6 }, rest]}
				/>
			</View>
			<Text variant="caption" tone="muted">
				{share > 0.6
					? "You sent most of this week's messages."
					: share < 0.4
						? "You received most of this week's messages."
						: "Your conversations were evenly balanced this week."}
			</Text>
		</View>
	);
}

export default function ActivityScreen() {
	const { colors } = useTheme();
	const activity = trpc.chat.getActivity.useQuery();
	const chats = trpc.chat.getUserChats.useQuery();
	const refreshing = activity.isRefetching || chats.isRefetching;
	return (
		<PageContent
			title="Activity"
			description="Your messaging over the last 7 days."
			refreshing={refreshing}
			onRefresh={() => {
				void activity.refetch();
				void chats.refetch();
			}}
		>
			{activity.isPending ? (
				<View accessibilityRole="progressbar" className="items-center py-10">
					<ActivityIndicator color={colors.accent} />
				</View>
			) : activity.isError ? (
				<EmptyState
					icon="cloud-offline-outline"
					title="Couldn't load your activity"
					description="Check your connection, then try again."
				>
					<Button
						label="Retry"
						compact
						onPress={() => void activity.refetch()}
					/>
				</EmptyState>
			) : (
				<View className="rounded-lg bg-surface p-5">
					<View className="flex-row">
						<View className="flex-1 gap-1">
							<Text variant="caption" tone="muted">
								Messages sent
							</Text>
							<Text variant="display" style={{ fontVariant: ["tabular-nums"] }}>
								{activity.data.sent.toLocaleString()}
							</Text>
						</View>
						<View className="w-px bg-border" />
						<View className="flex-1 gap-1 pl-5">
							<Text variant="caption" tone="muted">
								Messages received
							</Text>
							<Text variant="display" style={{ fontVariant: ["tabular-nums"] }}>
								{activity.data.received.toLocaleString()}
							</Text>
						</View>
					</View>
					<Balance
						sent={activity.data.sent}
						received={activity.data.received}
					/>
				</View>
			)}
			<Text
				variant="label"
				tone="muted"
				accessibilityRole="header"
				className="mt-8 mb-1"
			>
				Recent conversations
			</Text>
			{chats.data?.length ? (
				<View>
					{chats.data.slice(0, 5).map((chat) => (
						<Pressable
							key={chat.id}
							accessibilityRole="button"
							onPress={() =>
								router.push({
									pathname: "/chat/[chatId]",
									params: { chatId: chat.id },
								})
							}
							className="-mx-5 flex-row items-center gap-3.5 px-5 py-3 active:bg-raised"
						>
							<Avatar name={chat.name || "You"} image={chat.image} />
							<View className="flex-1">
								<Text variant="heading" numberOfLines={1}>
									{chat.title || chat.name || "You"}
								</Text>
								<Text variant="caption" tone="muted" numberOfLines={1}>
									{chat.lastMessage || "No messages yet"}
								</Text>
							</View>
							<Ionicons
								name="chevron-forward"
								size={18}
								color={colors.subtle}
							/>
						</Pressable>
					))}
				</View>
			) : chats.isPending ? null : (
				<EmptyState
					icon="chatbubbles-outline"
					title="Your conversations will appear here"
					description="Start one and it will show up in this list."
				>
					<Button
						label="Open messages"
						compact
						onPress={() => router.navigate("/")}
					/>
				</EmptyState>
			)}
		</PageContent>
	);
}
