import { type Chat, useChatStore } from "@wave/state";
import { router, useIsFocused } from "expo-router";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, RefreshControl, View } from "react-native";
import Animated, { Easing, LinearTransition } from "react-native-reanimated";
import ChatBox, { chatLabel } from "@/components/chat/ChatBox";
import ChatItemMenu from "@/components/chat/ChatItemMenu";
import MemoriesRail from "@/components/chat/MemoriesRail";
import SwipeableChat from "@/components/chat/SwipeableChat";
import NotificationsOffBanner from "@/components/dashboard/NotificationsOffBanner";
import {
	CompactBar,
	PageHeader,
	usePageScroll,
} from "@/components/dashboard/PageContent";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { SearchField } from "@/components/ui/SearchField";
import { ChatRowSkeleton } from "@/components/ui/Skeleton";
import { useTabBarSpace } from "@/components/ui/TabBar";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { useNow } from "@/hooks/useNow";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { authClient } from "@/lib/auth-client";
import { prefetchChat } from "@/lib/chat-prefetch";
import { haptics } from "@/lib/haptics";
import { openChat, pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";
import { trpc } from "@/lib/trpc-client";
import { getVisibleChats } from "@/lib/visible-chats";
import { warmWallpaperPhoto } from "@/lib/wallpaper";

const emptyChats: Chat[] = [];
const reorderChats = LinearTransition.duration(180).easing(
	Easing.out(Easing.cubic),
);

export default function ChatsScreen() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const name = session?.user.name ?? "";
	const { colors } = useTheme();
	const focused = useIsFocused();
	const { preferences, update: updatePreference } = useChatPreferences(userId);
	const [search, setSearch] = useState("");
	const [unreadOnly, setUnreadOnly] = useState(false);
	const [menuChat, setMenuChat] = useState<Chat | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);
	// The same query the realtime list keeps fresh; this screen only reads it.
	const query = trpc.chat.getUserChats.useQuery(undefined, {
		enabled: !!userId,
	});
	const utils = trpc.useUtils();
	const chats = useChatStore((state) => state.chats);
	const now = useNow();
	const { scrollY, onScroll } = usePageScroll();
	const tabBarSpace = useTabBarSpace();

	const refresh = usePullToRefresh(() => query.refetch());
	const allChats = chats.length ? chats : (query.data ?? emptyChats);
	const unreadChats = useMemo(
		() => allChats.filter((chat) => chat.unseenMessageCount > 0).length,
		[allChats],
	);
	const term = search.trim();
	const deferredTerm = useDeferredValue(term);
	const visibleChats = useMemo(
		() =>
			getVisibleChats(allChats, preferences, deferredTerm, unreadOnly, name),
		[allChats, preferences, deferredTerm, unreadOnly, name],
	);
	const loading = query.isPending && !allChats.length;
	const prefetchIds =
		!term && !unreadOnly
			? visibleChats
					.slice(0, 3)
					.map((chat) => chat.id)
					.join(",")
			: "";
	useEffect(() => {
		if (!userId || !focused || !prefetchIds || Platform.OS === "web") return;
		const ids = prefetchIds.split(",");
		let cancelled = false;
		let idle: number | undefined;
		const warmNext = () => {
			const chatId = ids.shift();
			if (cancelled || !chatId) return;
			idle = requestIdleCallback(() => {
				void prefetchChat(utils, chatId, true).then(warmNext);
			});
		};
		// Give a first tap and the initial inbox paint priority over speculative reads.
		const timer = setTimeout(warmNext, 400);
		return () => {
			cancelled = true;
			clearTimeout(timer);
			if (idle !== undefined) cancelIdleCallback(idle);
		};
	}, [focused, prefetchIds, userId, utils]);

	const nearbyPhoto = focused
		? visibleChats
				.slice(0, 3)
				.map((chat) => preferences[chat.id])
				.find(
					(preference) =>
						preference?.wallpaper === "photo" && preference.wallpaperImage,
				)?.wallpaperImage
		: undefined;
	useEffect(() => {
		if (!userId || !nearbyPhoto || Platform.OS === "web") return;
		const idle = requestIdleCallback(() =>
			warmWallpaperPhoto(nearbyPhoto, true),
		);
		return () => cancelIdleCallback(idle);
	}, [nearbyPhoto, userId]);

	const header = (
		<View>
			<PageHeader
				title="Messages"
				animated
				description={
					loading
						? "Loading conversations…"
						: unreadChats
							? `${unreadChats} unread ${unreadChats === 1 ? "conversation" : "conversations"}`
							: "You're all caught up"
				}
				scrollY={scrollY}
				action={
					<IconButton
						icon="create-outline"
						label="New message"
						filled
						tone="accent"
						onPress={() =>
							pushOnce("new-message", () => router.push("/new-message"))
						}
					/>
				}
			/>
			<View className="gap-3 px-5 pb-3">
				<SearchField
					label="Search conversations"
					placeholder="Search conversations"
					value={search}
					onChangeText={setSearch}
				/>
				<View className="flex-row flex-wrap gap-2">
					<Button
						label="Search messages"
						compact
						variant="secondary"
						onPress={() =>
							pushOnce("search-messages", () =>
								router.push({
									pathname: "/message-library",
									params: { view: "search" },
								}),
							)
						}
					/>
					<Button
						label="Saved messages"
						compact
						variant="secondary"
						onPress={() =>
							pushOnce("saved-messages", () =>
								router.push({
									pathname: "/message-library",
									params: { view: "saved" },
								}),
							)
						}
					/>
				</View>
				<View className="flex-row gap-2" accessibilityRole="tablist">
					{[false, true].map((unread) => {
						const selected = unreadOnly === unread;
						return (
							<Pressable
								key={String(unread)}
								accessibilityRole="tab"
								accessibilityState={{ selected }}
								onPress={() => {
									haptics.tap();
									setUnreadOnly(unread);
								}}
								className={`h-8 justify-center rounded-full px-3.5 ${selected ? "bg-bubble-own" : "border border-border bg-surface"}`}
							>
								<Text variant="label" tone={selected ? "onAccent" : "muted"}>
									{unread ? `Unread ${unreadChats}` : `All ${allChats.length}`}
								</Text>
							</Pressable>
						);
					})}
				</View>
			</View>
			{query.isError && (
				<View
					accessibilityRole="alert"
					className="mx-5 mb-2 flex-row items-center justify-between rounded-md bg-raised px-4 py-3"
				>
					<Text variant="caption" tone="muted">
						Could not refresh chats.
					</Text>
					<Button
						label="Retry"
						variant="ghost"
						compact
						pending={query.isFetching}
						onPress={() => void query.refetch()}
					/>
				</View>
			)}
			<NotificationsOffBanner />
			{!term && !unreadOnly && <MemoriesRail />}
			{loading && <ChatRowSkeleton />}
		</View>
	);

	return (
		<View className="flex-1 bg-background">
			<Animated.FlatList
				data={loading ? [] : visibleChats}
				keyExtractor={(chat) => chat.id}
				onScroll={onScroll}
				scrollEventThrottle={16}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				ListHeaderComponent={header}
				contentContainerStyle={{ paddingBottom: tabBarSpace + 16 }}
				// Reordering slides rows into place, so a chat jumping to the top is visible.
				itemLayoutAnimation={reorderChats}
				refreshControl={
					<RefreshControl
						{...refresh}
						tintColor={colors.accent}
						colors={[colors.accent]}
					/>
				}
				renderItem={({ item: chat }) => (
					<SwipeableChat
						preference={preferences[chat.id]}
						onUpdate={(change) => void updatePreference(chat.id, change)}
					>
						{(tap) => (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`${chatLabel(chat, name)}${chat.unseenMessageCount ? `, ${chat.unseenMessageCount} unread` : ""}`}
								accessibilityHint="Long press for conversation options"
								accessibilityActions={[{ name: "longpress", label: "Options" }]}
								onAccessibilityAction={() => {
									setMenuChat(chat);
									setMenuOpen(true);
								}}
								onPressIn={() => {
									const preference = preferences[chat.id];
									if (preference?.wallpaper === "photo")
										warmWallpaperPhoto(preference.wallpaperImage);
									void prefetchChat(utils, chat.id);
								}}
								onPress={tap(() => openChat(chat.id))}
								onLongPress={() => {
									haptics.lift();
									setMenuChat(chat);
									setMenuOpen(true);
								}}
								className="rounded-[24px] border border-border bg-surface active:bg-raised"
							>
								<ChatBox
									chat={chat}
									name={name}
									now={now}
									pinned={preferences[chat.id]?.pinned}
									muted={preferences[chat.id]?.muted}
								/>
							</Pressable>
						)}
					</SwipeableChat>
				)}
				ListEmptyComponent={
					loading ? undefined : (
						<EmptyState
							icon={
								term
									? "search"
									: unreadOnly
										? "checkmark-done"
										: "chatbubbles-outline"
							}
							title={
								term
									? "No conversations found"
									: unreadOnly
										? "You're all caught up"
										: "Your conversations start here"
							}
							description={
								term
									? "Try another name or message."
									: unreadOnly
										? "New unread messages will appear here."
										: "Find someone by username and say hello."
							}
						>
							{!term && !unreadOnly ? (
								<Button
									label="New message"
									compact
									onPress={() =>
										pushOnce("new-message", () => router.push("/new-message"))
									}
								/>
							) : null}
						</EmptyState>
					)
				}
			/>
			<CompactBar title="Messages" scrollY={scrollY} />
			{menuChat && (
				<ChatItemMenu
					chat={menuChat}
					label={chatLabel(menuChat, name)}
					preference={preferences[menuChat.id]}
					onUpdate={(change) => updatePreference(menuChat.id, change)}
					visible={menuOpen}
					onClose={() => setMenuOpen(false)}
				/>
			)}
		</View>
	);
}
