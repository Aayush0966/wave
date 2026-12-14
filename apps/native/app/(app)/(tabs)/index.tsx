import Ionicons from "@expo/vector-icons/Ionicons";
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
import { HorizonLandscape } from "@/components/ui/HorizonLandscape";
import { IconButton } from "@/components/ui/IconButton";
import { SearchField } from "@/components/ui/SearchField";
import { ChatRowSkeleton } from "@/components/ui/Skeleton";
import { useTabBarSpace } from "@/components/ui/TabBar";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { useNow } from "@/hooks/useNow";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { usePreferencesStore } from "@/lib/appearance";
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
	const { colors, dark, landscape } = useTheme();
	const memoriesEnabled = usePreferencesStore((state) => state.memoriesEnabled);
	const [searching, setSearching] = useState(false);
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

	const openSearch = () =>
		pushOnce("search-messages", () =>
			router.push({
				pathname: "/message-library",
				params: { view: "search", query: search.trim() },
			}),
		);
	const toggleUnread = (unread: boolean) => {
		haptics.tap();
		setUnreadOnly(unread);
	};
	const description = loading
		? "Loading conversations…"
		: unreadOnly && !dark
			? "Show all conversations"
			: unreadChats
				? `${unreadChats} unread ${unreadChats === 1 ? "conversation" : "conversations"}`
				: "You're all caught up";
	const header = (
		<View>
			<PageHeader
				title="Messages"
				transparent={landscape}
				animated
				scrollY={scrollY}
				description={
					dark || loading ? (
						description
					) : (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								unreadOnly
									? "Show all conversations"
									: "Show unread conversations"
							}
							onPress={() => toggleUnread(!unreadOnly)}
							hitSlop={6}
							className="flex-row items-center gap-1 self-start"
						>
							<Text variant="label" className="shrink">
								{description}
							</Text>
							<Ionicons
								name={unreadOnly ? "chevron-up" : "chevron-down"}
								color={colors.foreground}
								size={13}
							/>
						</Pressable>
					)
				}
				action={
					<IconButton
						icon="create-outline"
						label="New message"
						solid
						onPress={() =>
							pushOnce("new-message", () => router.push("/new-message"))
						}
					/>
				}
			/>
			<View className="px-5 pb-2">
				<View className="flex-row items-center gap-2">
					<View className="flex-1">
						<SearchField
							label="Search conversations"
							placeholder="Search conversations"
							value={search}
							onChangeText={setSearch}
							onFocus={() => setSearching(true)}
							onBlur={() => setSearching(false)}
							onSubmitEditing={openSearch}
						/>
					</View>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Saved messages"
						className="h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface active:bg-raised"
						onPress={() =>
							pushOnce("saved-messages", () =>
								router.push({
									pathname: "/message-library",
									params: { view: "saved" },
								}),
							)
						}
					>
						<Ionicons
							name="bookmark-outline"
							size={22}
							color={colors.foreground}
						/>
					</Pressable>
				</View>
				{(searching || !!term) && (
					<Pressable
						accessibilityRole="button"
						onPress={openSearch}
						className="min-h-11 flex-row items-center gap-2"
					>
						<Ionicons
							name="search-outline"
							size={18}
							color={colors.accentInk}
						/>
						<Text
							variant="label"
							tone="accent"
							numberOfLines={1}
							className="flex-1"
						>
							Search messages{term ? ` for “${term}”` : ""}
						</Text>
						<Ionicons
							name="chevron-forward"
							size={16}
							color={colors.accentInk}
						/>
					</Pressable>
				)}
				{dark && (
					<View className="mt-1 flex-row gap-6" accessibilityRole="tablist">
						{[false, true].map((unread) => {
							const selected = unread === unreadOnly;
							return (
								<Pressable
									key={String(unread)}
									accessibilityRole="tab"
									accessibilityState={{ selected }}
									onPress={() => toggleUnread(unread)}
									className="h-11 justify-center px-1"
									style={{
										borderBottomWidth: 2.5,
										borderBottomColor: selected ? colors.accent : "transparent",
									}}
								>
									<Text
										variant={selected ? "heading" : "body"}
										tone={selected ? "default" : "muted"}
									>
										{unread ? "Unread" : "All"}
									</Text>
								</Pressable>
							);
						})}
					</View>
				)}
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
			{memoriesEnabled && !term && !unreadOnly && <MemoriesRail />}
			{loading && <ChatRowSkeleton />}
		</View>
	);

	return (
		<View className="flex-1 bg-background">
			{landscape && <HorizonLandscape position="inbox" />}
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
								className="overflow-hidden rounded-[20px] border px-1.5 hover:bg-raised active:bg-raised"
								style={{
									borderColor: landscape
										? `${colors.foreground}28`
										: colors.border,
								}}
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
