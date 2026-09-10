import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { useChatStore } from "@wave/state";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useState } from "react";
import { FlatList, Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ConversationThemeScope } from "@/components/chat/ConversationThemeScope";
import { ModalHeader } from "@/components/modal/ModalHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { authClient } from "@/lib/auth-client";
import { resolveConversationTheme } from "@/lib/chat-appearance";
import { mediaSource } from "@/lib/chat-media";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";

const kinds = {
	all: "All",
	media: "Media",
	photos: "Photos",
	videos: "Videos",
	links: "Links",
} as const;
type Kind = keyof typeof kinds;
type Filters = {
	query: string;
	from: string;
	before: string;
	personId?: string;
};

function parseDay(value: string, nextDay = false) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
	const date = new Date(`${value}T00:00:00`);
	if (Number.isNaN(date.valueOf())) return;
	const [year, month, day] = value.split("-").map(Number);
	if (
		year !== date.getFullYear() ||
		month !== date.getMonth() + 1 ||
		day !== date.getDate()
	)
		return;
	if (nextDay) date.setDate(date.getDate() + 1);
	return date.toISOString();
}

function firstLink(value: string | null) {
	const match = value
		?.match(/https?:\/\/[^\s<>"']+/i)?.[0]
		.replace(/[.,!?;)\]]+$/, "");
	if (!match) return;
	try {
		return new URL(match).href;
	} catch {
		return;
	}
}

function SharedLibraryTheme({
	chatId,
	userId,
	children,
}: {
	chatId: string;
	userId: string;
	children: ReactNode;
}) {
	const { preferences } = useChatPreferences(userId);
	const chat = trpc.chat.getChatById.useQuery({ chatId }, chatRoomCache);
	return (
		<ConversationThemeScope
			theme={resolveConversationTheme(
				chat.data?.theme,
				preferences[chatId]?.theme,
			)}
		>
			{children}
		</ConversationThemeScope>
	);
}

export default function MessageLibrary() {
	const params = useLocalSearchParams<{ view?: string; chatId?: string }>();
	const view =
		params.view === "saved"
			? "saved"
			: params.view === "shared"
				? "shared"
				: "search";
	const chatId = typeof params.chatId === "string" ? params.chatId : undefined;
	const title =
		view === "saved"
			? "Saved messages"
			: view === "shared"
				? "Shared media and links"
				: "Search messages";
	const [kind, setKind] = useState<Kind>(view === "shared" ? "media" : "all");
	const [draft, setDraft] = useState<Filters>({
		query: "",
		from: "",
		before: "",
	});
	const [filters, setFilters] = useState<Filters | null>(null);
	const [sharedSender, setSharedSender] = useState<string>();
	const [showFilters, setShowFilters] = useState(false);
	const [filterError, setFilterError] = useState("");
	const insets = useSafeAreaInsets();
	const ownId = authClient.useSession().data?.user.id;
	const people = useChatStore((state) => state.chats);
	const utils = trpc.useUtils();
	const conversation = trpc.chat.getChatById.useQuery(
		{ chatId: chatId ?? "" },
		{ ...chatRoomCache, enabled: view === "shared" && !!chatId },
	);
	const sharedPeople = [
		{ id: undefined, name: "Everyone" },
		...(conversation.data?.chatParticipants.map(({ user }) => ({
			id: user.id,
			name: user.id === ownId ? "You" : user.name,
		})) ?? []),
	];
	const results = trpc.message.browse.useInfiniteQuery(
		{
			view,
			chatId,
			kind,
			query: filters?.query,
			personId: view === "shared" ? sharedSender : filters?.personId,
			from: filters?.from || undefined,
			before: filters?.before || undefined,
		},
		{
			enabled:
				(view !== "search" || filters !== null) &&
				(view !== "shared" || !!chatId),
			getNextPageParam: (page) => page.nextCursor ?? undefined,
		},
	);
	const unsave = trpc.message.save.useMutation({
		onSuccess: (_, { messageId }) => {
			utils.message.savedStatus.setData({ messageId }, false);
			void utils.message.browse.invalidate();
		},
		onError: () =>
			toast.error("Couldn’t remove this saved message. Try again."),
	});
	const close = () =>
		router.canGoBack() ? router.back() : router.replace("/");
	const search = () => {
		const from = draft.from ? parseDay(draft.from) : "";
		const before = draft.before ? parseDay(draft.before, true) : "";
		if (
			from === undefined ||
			before === undefined ||
			(from && before && from >= before)
		) {
			setFilterError("Enter valid dates in YYYY-MM-DD order.");
			return;
		}
		setFilterError("");
		setFilters({ ...draft, query: draft.query.trim(), from, before });
	};
	const messages = results.data?.pages.flatMap((page) => page.messages) ?? [];
	const openMessage = (chat: string, messageId: string) => {
		useChatStore.getState().focusMessage(chat, messageId);
		if (view === "shared" && chat === chatId && router.canGoBack())
			router.back();
		else
			router.replace({ pathname: "/chat/[chatId]", params: { chatId: chat } });
	};

	const content = (
		<View className="flex-1 bg-background">
			<ModalHeader title={title} onClose={close} />
			<FlatList
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{
					paddingHorizontal: 20,
					paddingBottom: insets.bottom + 20,
				}}
				data={messages}
				keyExtractor={(item) => item.id}
				ListHeaderComponent={
					<View className="gap-2 py-3">
						{view === "search" && (
							<>
								<SearchField
									label="Search all messages"
									placeholder="Search all messages"
									value={draft.query}
									onChangeText={(query) =>
										setDraft((current) => ({ ...current, query }))
									}
									onSubmitEditing={search}
									maxLength={200}
								/>
								<View className="flex-row gap-2">
									<Button label="Search" compact onPress={search} />
									<Button
										label={showFilters ? "Hide filters" : "Filters"}
										compact
										variant="secondary"
										onPress={() => setShowFilters((shown) => !shown)}
									/>
								</View>
								{showFilters && (
									<View className="gap-2">
										<View className="flex-row gap-2">
											<View className="flex-1">
												<TextField
													label="From YYYY-MM-DD"
													value={draft.from}
													onChangeText={(from) =>
														setDraft((current) => ({ ...current, from }))
													}
													maxLength={10}
												/>
											</View>
											<View className="flex-1">
												<TextField
													label="Through YYYY-MM-DD"
													value={draft.before}
													onChangeText={(before) =>
														setDraft((current) => ({ ...current, before }))
													}
													maxLength={10}
												/>
											</View>
										</View>
										<Text variant="label">Sent by</Text>
										<ScrollView
											horizontal
											contentContainerClassName="flex-row gap-2"
											keyboardShouldPersistTaps="handled"
										>
											<Button
												label="Anyone"
												compact
												variant={!draft.personId ? "primary" : "secondary"}
												onPress={() =>
													setDraft((current) => ({
														...current,
														personId: undefined,
													}))
												}
											/>
											{ownId && (
												<Button
													label="You"
													compact
													variant={
														draft.personId === ownId ? "primary" : "secondary"
													}
													onPress={() =>
														setDraft((current) => ({
															...current,
															personId: ownId,
														}))
													}
												/>
											)}
											{[
												...new Map(
													people.flatMap((chat) =>
														chat.otherUserId
															? [
																	[
																		chat.otherUserId,
																		chat.name || "Unknown",
																	] as const,
																]
															: [],
													),
												).entries(),
											].map(([id, name]) => (
												<Button
													key={id}
													label={name}
													compact
													variant={
														draft.personId === id ? "primary" : "secondary"
													}
													onPress={() =>
														setDraft((current) => ({
															...current,
															personId: id,
														}))
													}
												/>
											))}
										</ScrollView>
									</View>
								)}
								{filterError && (
									<Text
										variant="caption"
										tone="danger"
										accessibilityRole="alert"
									>
										{filterError}
									</Text>
								)}
							</>
						)}
						{view === "shared" && (
							<>
								<Text variant="label">Sent by</Text>
								<ScrollView
									horizontal
									contentContainerClassName="flex-row gap-2"
								>
									{sharedPeople.map(({ id, name }) => (
										<Button
											key={id ?? "everyone"}
											label={name}
											compact
											variant={id === sharedSender ? "primary" : "secondary"}
											onPress={() => setSharedSender(id)}
										/>
									))}
								</ScrollView>
							</>
						)}
						{view !== "saved" && (
							<ScrollView horizontal contentContainerClassName="flex-row gap-2">
								{(view === "search"
									? (["all", "media", "links"] as const)
									: (["media", "photos", "videos", "links"] as const)
								).map((value) => (
									<Button
										key={value}
										label={kinds[value]}
										compact
										variant={kind === value ? "primary" : "secondary"}
										onPress={() => {
											setKind(value);
											if (view === "search" && !filters) search();
										}}
									/>
								))}
							</ScrollView>
						)}
					</View>
				}
				ListEmptyComponent={
					view === "search" && !filters ? undefined : results.isPending &&
						results.isFetching ? (
						<Text variant="caption" tone="muted">
							Loading messages…
						</Text>
					) : results.isError ? (
						<EmptyState
							icon="cloud-offline-outline"
							title="Couldn’t load messages."
						>
							<Button
								label="Try again"
								pending={results.isFetching}
								onPress={() => void results.refetch()}
							/>
						</EmptyState>
					) : (
						<EmptyState
							icon={view === "saved" ? "bookmark-outline" : "search-outline"}
							title={
								view === "saved"
									? "No saved messages"
									: view === "shared"
										? `No shared ${kinds[kind].toLowerCase()}`
										: "No matching messages"
							}
							description={
								view === "saved"
									? "Press and hold a message to save it here."
									: undefined
							}
						/>
					)
				}
				renderItem={({ item }) => {
					const attachment = item.MessageAttachment[0]?.attachmentUrl;
					const media =
						item.messageType === "IMAGE" || item.messageType === "VIDEO";
					const link =
						view === "shared" && kind === "links"
							? firstLink(item.content)
							: undefined;
					return (
						<View className="gap-2 border-border border-b-hairline py-3">
							<Pressable
								accessibilityRole="button"
								accessibilityHint="Opens the original message"
								onPress={() => openMessage(item.chatId, item.id)}
								className="gap-1"
							>
								<Text variant="label">
									{item.sender.user.id === ownId
										? "You"
										: item.sender.user.name}{" "}
									· {new Date(item.createdAt).toLocaleDateString()}
								</Text>
								<Text variant="body" numberOfLines={3}>
									{item.content || mediaLabel(item.messageType) || "Message"}
								</Text>
							</Pressable>
							{view === "shared" && media && attachment && kind !== "links" && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										item.messageType === "IMAGE"
											? "Open shared photo"
											: "Play shared video"
									}
									onPress={() =>
										router.push({
											pathname: "/media",
											params: {
												url: attachment,
												kind: item.messageType === "IMAGE" ? "image" : "video",
												chatId: item.chatId,
												messageId: item.id,
											},
										})
									}
								>
									{item.messageType === "IMAGE" ? (
										<Image
											source={mediaSource(attachment)}
											contentFit="cover"
											style={{ height: 148, borderRadius: 10 }}
										/>
									) : (
										<Text variant="label" tone="accent">
											Play video
										</Text>
									)}
								</Pressable>
							)}
							{link && (
								<Button
									label="Open link"
									compact
									variant="secondary"
									onPress={() =>
										void Linking.openURL(link).catch(() =>
											toast.error("Couldn’t open this link."),
										)
									}
								/>
							)}
							{view === "saved" && (
								<Button
									label="Remove from saved"
									compact
									variant="ghost"
									disabled={unsave.isPending}
									onPress={() =>
										unsave.mutate({ messageId: item.id, saved: false })
									}
								/>
							)}
						</View>
					);
				}}
				ListFooterComponent={
					results.hasNextPage ? (
						<Button
							label={
								results.isFetchNextPageError
									? "Retry loading more"
									: "Load more"
							}
							variant="secondary"
							pending={results.isFetchingNextPage}
							onPress={() => void results.fetchNextPage()}
						/>
					) : undefined
				}
			/>
		</View>
	);
	return view === "shared" && chatId ? (
		<SharedLibraryTheme chatId={chatId} userId={ownId ?? ""}>
			{content}
		</SharedLibraryTheme>
	) : (
		content
	);
}
