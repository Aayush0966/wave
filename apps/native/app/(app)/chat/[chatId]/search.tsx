import { useChatStore } from "@wave/state";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { ConversationThemeScope } from "@/components/chat/ConversationThemeScope";
import { ModalHeader } from "@/components/modal/ModalHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { authClient } from "@/lib/auth-client";
import {
	resolveConversationTheme,
	useConversationTheme,
} from "@/lib/chat-appearance";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { trpc } from "@/lib/trpc-client";

function Highlight({ text, query }: { text: string; query: string }) {
	const index = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
	if (index < 0 || !query)
		return (
			<Text variant="body" numberOfLines={3}>
				{text}
			</Text>
		);
	const start = Math.max(0, index - 60);
	const end = Math.min(text.length, index + query.length + 120);
	return (
		<Text variant="body" numberOfLines={3}>
			{start > 0 ? "…" : ""}
			{text.slice(start, index)}
			<Text variant="body" tone="accent" className="bg-accent-soft">
				{text.slice(index, index + query.length)}
			</Text>
			{text.slice(index + query.length, end)}
			{end < text.length ? "…" : ""}
		</Text>
	);
}

export default function ChatSearchScreen() {
	const { chatId } = useLocalSearchParams<{ chatId: string }>();
	const { data: session } = authClient.useSession();
	const { preferences } = useChatPreferences(session?.user.id ?? "");
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	const closing = useRef(false);
	const returnToChat = (messageId?: string) => {
		if (closing.current) return;
		closing.current = true;
		if (messageId) useChatStore.getState().focusMessage(chatId, messageId);
		router.dismissTo({ pathname: "/chat/[chatId]", params: { chatId } });
	};
	useEffect(() => {
		const timer = setTimeout(() => setQuery(input.trim()), 250);
		return () => clearTimeout(timer);
	}, [input]);
	const chat = trpc.chat.getChatById.useQuery({ chatId }, chatRoomCache);
	const theme = resolveConversationTheme(
		chat.data?.theme,
		preferences[chatId]?.theme,
	);
	const { colors } = useConversationTheme(theme);
	const participantNames = Object.fromEntries(
		(chat.data?.chatParticipants ?? []).map((participant) => [
			participant.id,
			participant.user.name,
		]),
	);
	const currentParticipantId = chat.data?.chatParticipants.find(
		(participant) => participant.user.id === session?.user.id,
	)?.id;
	const results = trpc.message.search.useInfiniteQuery(
		{ chatId, query },
		{
			enabled: !!query,
			retry: 1,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
		},
	);
	const messages = results.data?.pages.flatMap((page) => page.messages) ?? [];
	const waiting = input.trim() !== query || results.isLoading;
	const showResults = !!input.trim() && !waiting;
	return (
		<ConversationThemeScope theme={theme}>
			<View className="flex-1 bg-background">
				<ModalHeader title="Search messages" onClose={() => returnToChat()} />
				<View className="px-5 pt-4 pb-2">
					<SearchField
						label="Search messages in this chat"
						placeholder="Search this conversation"
						value={input}
						maxLength={200}
						autoFocus
						onChangeText={setInput}
					/>
				</View>
				<FlatList
					data={showResults && !results.error ? messages : []}
					keyExtractor={(message) => message.id}
					keyboardShouldPersistTaps="handled"
					keyboardDismissMode="on-drag"
					onEndReached={() => {
						if (results.hasNextPage && !results.isFetchingNextPage)
							void results.fetchNextPage();
					}}
					renderItem={({ item: message, index }) => (
						<Animated.View
							entering={FadeInDown.delay(Math.min(index, 8) * 25)
								.duration(180)
								.easing(Easing.out(Easing.cubic))}
						>
							<Pressable
								accessibilityRole="button"
								accessibilityHint="Shows this message in the conversation"
								onPress={() => returnToChat(message.id)}
								className="gap-1 border-border border-b-hairline px-5 py-3.5 active:bg-raised"
							>
								<View className="flex-row items-center justify-between gap-3">
									<Text variant="label" numberOfLines={1} className="flex-1">
										{message.senderId === currentParticipantId
											? "You"
											: participantNames[message.senderId] || "Unknown sender"}
									</Text>
									<Text variant="meta" tone="subtle">
										{new Date(message.createdAt).toLocaleString([], {
											month: "short",
											day: "numeric",
											hour: "numeric",
											minute: "2-digit",
										})}
									</Text>
								</View>
								<Highlight text={message.content ?? ""} query={query} />
							</Pressable>
						</Animated.View>
					)}
					ListFooterComponent={
						results.isFetchingNextPage ? (
							<ActivityIndicator className="py-4" color={colors.muted} />
						) : undefined
					}
					ListEmptyComponent={
						!input.trim() ? (
							<EmptyState
								icon="search"
								title="Find a message"
								description="Search the text of this conversation."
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
						) : results.error ? (
							<EmptyState
								icon="cloud-offline-outline"
								title="Could not search"
								description="Check your connection and try again."
							>
								<Button
									label="Retry"
									compact
									onPress={() => void results.refetch()}
								/>
							</EmptyState>
						) : (
							<EmptyState
								icon="document-text-outline"
								title="No messages found"
								description="Try a different word."
							/>
						)
					}
				/>
			</View>
		</ConversationThemeScope>
	);
}
