import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { ModalHeader } from "@/components/modal/ModalHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

export default function NewMessageScreen() {
	const { colors } = useTheme();
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	useEffect(() => {
		const timer = setTimeout(() => setQuery(input.trim().toLowerCase()), 250);
		return () => clearTimeout(timer);
	}, [input]);
	const users = trpc.user.getByUsername.useQuery(
		{ username: query },
		{ enabled: !!query },
	);
	const utils = trpc.useUtils();
	const create = trpc.chat.createChat.useMutation({
		onSuccess: (chat) => {
			void utils.chat.getUserChats.invalidate();
			router.dismiss();
			router.push({ pathname: "/chat/[chatId]", params: { chatId: chat.id } });
		},
		onError: () =>
			toast.error("Could not open this conversation. Please try again."),
	});
	const waiting = input.trim().toLowerCase() !== query || users.isLoading;
	const searching = !!input.trim();
	return (
		<View className="flex-1 bg-background">
			<ModalHeader title="New message" />
			<View className="px-5 pt-4 pb-2">
				<SearchField
					label="Find a person by username"
					placeholder="Search by username"
					value={input}
					maxLength={20}
					autoFocus
					onChangeText={setInput}
				/>
			</View>
			<FlatList
				data={searching && !waiting && !users.isError ? (users.data ?? []) : []}
				keyExtractor={(user) => user.id}
				keyboardShouldPersistTaps="handled"
				renderItem={({ item: user, index }) => (
					<Animated.View
						entering={FadeInDown.delay(index * 30)
							.duration(180)
							.easing(Easing.out(Easing.cubic))}
					>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`Message ${user.name}, @${user.username}`}
							disabled={create.isPending}
							onPress={() => create.mutate({ userId: user.id })}
							className="flex-row items-center gap-3.5 px-5 py-3 active:bg-raised"
							style={{
								opacity:
									create.isPending && create.variables?.userId !== user.id
										? 0.5
										: 1,
							}}
						>
							<Avatar name={user.name} image={user.image} />
							<View className="flex-1">
								<Text variant="heading" numberOfLines={1}>
									{user.name}
								</Text>
								<Text variant="caption" tone="muted" numberOfLines={1}>
									@{user.username}
								</Text>
							</View>
							{create.isPending && create.variables?.userId === user.id ? (
								<ActivityIndicator size="small" color={colors.accent} />
							) : (
								<Ionicons
									name="chatbubble-outline"
									size={20}
									color={colors.muted}
								/>
							)}
						</Pressable>
					</Animated.View>
				)}
				ListEmptyComponent={
					!searching ? (
						<EmptyState
							icon="at"
							title="Start a conversation"
							description="Search by username to find someone."
						/>
					) : waiting ? (
						<View
							accessibilityRole="progressbar"
							className="flex-row items-center justify-center gap-2 py-10"
						>
							<ActivityIndicator size="small" color={colors.muted} />
							<Text variant="caption" tone="muted">
								Searching…
							</Text>
						</View>
					) : users.isError ? (
						<EmptyState
							icon="cloud-offline-outline"
							title="Could not search"
							description="Check your connection and try again."
						>
							<Button
								label="Retry"
								compact
								onPress={() => void users.refetch()}
							/>
						</EmptyState>
					) : (
						<EmptyState
							icon="person-outline"
							title="No people found"
							description="Check the spelling of the username."
						/>
					)
				}
			/>
		</View>
	);
}
