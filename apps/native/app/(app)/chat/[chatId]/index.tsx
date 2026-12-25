import type { MessageFull } from "@wave/db";
import type {
	ChatBackgroundChange,
	ChatBackgroundMetadata,
} from "@wave/db/schemas/chat-background";
import {
	type ChatPreference,
	resolveChatSummary,
	useChatStore,
} from "@wave/state";
import {
	type ErrorBoundaryProps,
	router,
	Stack,
	useFocusEffect,
	useIsFocused,
	useLocalSearchParams,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Platform, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatHeader from "@/components/chat/ChatHeader";
import ConversationSettings from "@/components/chat/ConversationSettings";
import { ConversationThemeScope } from "@/components/chat/ConversationThemeScope";
import ConversationWallpaper from "@/components/chat/ConversationWallpaper";
import { DrawingPad } from "@/components/chat/DrawingGame";
import LiveLocationSheet from "@/components/chat/LiveLocationSheet";
import type { BubbleRect } from "@/components/chat/Message";
import MessageActions from "@/components/chat/MessageActions";
import MessageComposer from "@/components/chat/MessageComposer";
import MessageInfoSheet from "@/components/chat/MessageInfoSheet";
import MessageList from "@/components/chat/MessageList";
import MomentsSheet from "@/components/chat/MomentsSheet";
import NicknameSheet from "@/components/chat/NicknameSheet";
import { MomentsStrip, PinnedBar } from "@/components/chat/RoomBanners";
import { ScheduledList } from "@/components/chat/ScheduleSheet";
import SecretKnockSheet from "@/components/chat/SecretKnockSheet";
import TogetherSheet, { TogetherBanner } from "@/components/chat/TogetherSheet";
import EffectOverlay from "@/components/effects/EffectOverlay";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { RecoveryScreen } from "@/components/ui/RecoveryScreen";
import type { SheetAction } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { activeChat } from "@/lib/active-chat";
import { authClient } from "@/lib/auth-client";
import { callsSupported, startCall } from "@/lib/call-client";
import {
	resolveConversationBackground,
	resolveConversationTheme,
	useConversationTheme,
} from "@/lib/chat-appearance";
import { chatRoomCache } from "@/lib/chat-prefetch";
import { deserializeMessage } from "@/lib/deserialize-message";
import { pushOnce } from "@/lib/navigation";
import { widget } from "@/lib/photo-widget";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { uploadWallpaperPhoto } from "@/lib/wallpaper";

/** Grows with the keyboard so the list and composer ride on top of it, frame for frame.
 * The height/progress come straight from the KeyboardProvider, so every keyboard
 * transition moves the spacer — no handler registration that can miss frames. */
function KeyboardSpacer() {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const { height, progress } = useReanimatedKeyboardAnimation();
	const bottomInset = insets.bottom;
	// The library reports height as a negative translateY (0 → -keyboardHeight),
	// so flip it into a positive spacer height.
	const style = useAnimatedStyle(() => {
		const keyboard = Math.abs(height.value);
		const p = Math.max(0, Math.min(1, progress.value));
		return { height: keyboard + bottomInset * (1 - p) };
	});
	return <Animated.View style={[{ backgroundColor: colors.surface }, style]} />;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
	return <RecoveryScreen {...props} onBack={() => router.replace("/")} />;
}

const noMessages: MessageFull[] = [];

export default function ChatScreen() {
	const { chatId } = useLocalSearchParams<{ chatId: string }>();
	const focused = useIsFocused();
	const { data: session, refetch: refreshSession } = authClient.useSession();
	const userId = session?.user.id ?? "";
	const listChat = useChatStore((state) =>
		state.chats.find((chat) => chat.id === chatId),
	);
	const hasLocalMessages = useChatStore(
		(state) => !!state.chatMessages[chatId]?.length,
	);
	const { preferences, update: updatePreference } = useChatPreferences(userId);
	const preference = preferences[chatId];
	const [locationOpen, setLocationOpen] = useState(false);
	const [drawing, setDrawing] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState<boolean | null>(null);
	const [sheet, setSheet] = useState<
		| "moments"
		| "nickname"
		| "scheduled"
		| "knock"
		| "together"
		| "widget"
		| null
	>(null);
	const [info, setInfo] = useState<{
		message: MessageFull;
		open: boolean;
	} | null>(null);
	const [actionTarget, setActionTarget] = useState<{
		message: MessageFull;
		rect: BubbleRect;
	} | null>(null);
	const [revealedMessageId, setRevealedMessageId] = useState<string | null>(
		null,
	);
	const openMessageActions = useCallback(
		(message: MessageFull, rect: BubbleRect) => {
			setRevealedMessageId(null);
			setActionTarget({ message, rect });
		},
		[],
	);
	const chat = trpc.chat.getChatById.useQuery(
		{ chatId },
		{ ...chatRoomCache, retry: 1, refetchOnWindowFocus: "always" },
	);
	// Use the same key and freshness window as the inbox prefetch.
	const firstPage = trpc.message.getMessagesByChatId.useQuery(
		{ chatId },
		chatRoomCache,
	);
	const initialMessages = useMemo(
		() => firstPage.data?.messages.map(deserializeMessage) ?? noMessages,
		[firstPage.data],
	);

	// Theme and nickname changes arrive as system notices; refetch the chat so this phone
	// picks up the new theme and names the moment the other person changes them.
	const latestNotice = useChatStore((state) => {
		const ids = state.chatMessages[chatId];
		if (!ids) return null;
		for (let i = ids.length - 1; i >= Math.max(0, ids.length - 30); i--) {
			const message = state.messagesById[ids[i] ?? ""];
			if (message?.messageType === "SYSTEM") return message.id;
		}
		return null;
	});
	const refetchChat = useRef(chat.refetch);
	refetchChat.current = chat.refetch;
	const seenNotice = useRef(latestNotice);
	useEffect(() => {
		if (latestNotice === seenNotice.current) return;
		seenNotice.current = latestNotice;
		void refetchChat.current();
	}, [latestNotice]);
	const utils = trpc.useUtils();
	const setSharedBackground = trpc.chat.setBackground.useMutation({
		meta: { showErrorToast: false },
	});
	const setSharedTheme = trpc.chat.setTheme.useMutation({
		meta: { showErrorToast: false },
		onSuccess: ({ theme, background }, { chatId }) => {
			utils.chat.getChatById.setData(
				{ chatId },
				(data) => data && { ...data, theme, background },
			);
			void updatePreference(chatId, { theme, wallpaper: undefined });
		},
		onSettled: () => void refetchChat.current(),
		onError: () => toast.error("Couldn’t update the chat theme. Try again."),
	});
	const [pendingTheme, setPendingTheme] = useState<ChatPreference["theme"]>();
	const changingAppearance = useRef(false);
	const [backgroundSaving, setBackgroundSaving] = useState(false);
	const saveBackground = async (
		save: () => Promise<ChatBackgroundMetadata>,
	) => {
		if (changingAppearance.current) return;
		changingAppearance.current = true;
		setBackgroundSaving(true);
		try {
			const background = await save();
			utils.chat.getChatById.setData(
				{ chatId },
				(data) => data && { ...data, background },
			);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Couldn’t change the chat background.",
			);
		} finally {
			changingAppearance.current = false;
			setBackgroundSaving(false);
			void refetchChat.current();
		}
	};

	useFocusEffect(
		useCallback(() => {
			activeChat.set(chatId);
			return () => activeChat.set(null);
		}, [chatId]),
	);

	const otherParticipant = chat.data?.chatParticipants.find(
		(participant) => participant.user.id !== userId,
	);
	const sender = chat.data?.chatParticipants.find(
		(participant) => participant.user.id === userId,
	);
	const senderId = sender?.id ?? listChat?.participantId;
	const realName = otherParticipant?.user.name ?? null;
	const canPlay =
		!!otherParticipant &&
		chat.data?.chatParticipants.length === 2 &&
		!chat.data.isBlocked &&
		chat.data.chatParticipants.every((participant) => !participant.removedAt);
	const chatActions: SheetAction[] = canPlay
		? [
				...(Platform.OS !== "web"
					? [
							{
								label: "Draw",
								icon: "brush-outline" as const,
								onPress: () => {
									Keyboard.dismiss();
									setDrawing(true);
								},
							},
							{
								label: "Location",
								icon: "location-outline" as const,
								onPress: () => {
									setDrawing(false);
									setLocationOpen(true);
								},
							},
						]
					: []),
				{
					label: "Open Together",
					icon: "gift-outline",
					onPress: () => {
						setDrawing(false);
						setSheet("together");
					},
				},
				...(widget
					? [
							{
								label: "Our Widget",
								icon: "grid-outline" as const,
								onPress: () => {
									setDrawing(false);
									setSheet("widget");
								},
							},
						]
					: []),
				{
					label: "Secret Knock",
					icon: "hand-left-outline",
					onPress: () => {
						setDrawing(false);
						setSheet("knock");
					},
				},
			]
		: [];
	// The shared theme both people see wins; a theme picked before themes were shared
	// stays as a personal fallback until someone picks one for the chat.
	const theme =
		pendingTheme ??
		resolveConversationTheme(chat.data?.theme, preference?.theme);
	const { colors } = useConversationTheme(theme);
	const appearance = resolveConversationBackground(
		chatId,
		pendingTheme
			? { style: "theme", dim: null, photoId: null }
			: chat.data?.background,
		preference,
	);
	const updateChat = (change: Partial<ChatPreference>) => {
		const { theme: nextTheme, ...rest } = change;
		if (nextTheme && !changingAppearance.current) {
			changingAppearance.current = true;
			setPendingTheme(nextTheme);
			setSharedTheme.mutate(
				{ chatId, theme: nextTheme },
				{
					onSettled: () => {
						changingAppearance.current = false;
						setPendingTheme(undefined);
					},
				},
			);
		}
		if (Object.keys(rest).length) updatePreference(chatId, rest);
	};
	const name =
		otherParticipant?.nickname ??
		otherParticipant?.user.name ??
		listChat?.name ??
		(chat.data ? (session?.user.name ?? "") : "");
	const image = otherParticipant?.user.image ?? listChat?.image ?? null;
	const participantNames = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.nickname ?? participant.user.name,
				]),
			),
		[chat.data],
	);
	const participantPhotos = useMemo(
		() =>
			Object.fromEntries(
				(chat.data?.chatParticipants ?? []).map((participant) => [
					participant.id,
					participant.user.id === otherParticipant?.user.id
						? image
						: (participant.user.image ??
							(participant.user.id === userId
								? (session?.user.image ?? null)
								: null)),
				]),
			),
		[chat.data, image, otherParticipant?.user.id, session?.user.image, userId],
	);
	const menuChat = useMemo(
		() =>
			resolveChatSummary(
				listChat,
				chat.data && sender
					? {
							id: chat.data.id,
							participantId: sender.id,
							otherUserId: otherParticipant?.user.id ?? null,
							isBlocked: chat.data.isBlocked,
							blockedByMe: chat.data.blockedByMe,
							title: chat.data.title ?? "",
							image,
							name: name || null,
						}
					: null,
			),
		[listChat, chat.data, sender, otherParticipant, image, name],
	);

	const sessionExpired = [chat.error, firstPage.error].some(
		(error) => error?.data?.code === "UNAUTHORIZED",
	);
	if (sessionExpired)
		return (
			<ConversationThemeScope theme={theme}>
				<View className="flex-1 justify-center bg-background">
					<EmptyState
						icon="lock-closed-outline"
						title="Your session expired."
						description="Sign in again to open this conversation."
					>
						<Button
							label="Sign in again"
							onPress={() =>
								void refreshSession()
									.then(() =>
										Promise.all([chat.refetch(), firstPage.refetch()]),
									)
									.catch(() =>
										toast.error("Couldn’t check your session. Try again."),
									)
							}
						/>
					</EmptyState>
				</View>
			</ConversationThemeScope>
		);
	const chatUnavailable = [chat.error, firstPage.error].some((error) =>
		["NOT_FOUND", "FORBIDDEN"].some((code) => code === error?.data?.code),
	);
	if (chatUnavailable)
		return (
			<ConversationThemeScope theme={theme}>
				<View className="flex-1 bg-background">
					<ChatHeader chatId={chatId} senderId={null} name="" image={null} />
					<EmptyState
						icon="chatbubble-outline"
						title="Conversation not found"
						description="It may have been removed, or you're no longer part of it."
					>
						<Button
							label="Back to chats"
							compact
							onPress={() =>
								router.canGoBack() ? router.back() : router.replace("/")
							}
						/>
					</EmptyState>
				</View>
			</ConversationThemeScope>
		);

	const failed = chat.isError || firstPage.isError;
	const ready = firstPage.data && senderId;
	return (
		<ConversationThemeScope theme={theme} wallpaper={appearance.wallpaper}>
			<Stack.Screen
				options={{
					gestureEnabled: !settingsOpen,
					contentStyle: { backgroundColor: colors.background },
				}}
			/>
			<View className="flex-1 bg-background">
				<ChatHeader
					chatId={chatId}
					senderId={senderId ?? null}
					peerUserId={otherParticipant?.user.id}
					name={name || "Conversation"}
					image={image}
					onCall={
						callsSupported &&
						otherParticipant &&
						sender &&
						chat.data?.chatParticipants.length === 2 &&
						!menuChat?.isBlocked
							? (kind) =>
									void startCall(
										chatId,
										{ id: otherParticipant.user.id, name, image },
										kind,
									)
							: undefined
					}
					onSettings={
						senderId
							? () => {
									Keyboard.dismiss();
									setSettingsOpen(true);
								}
							: undefined
					}
				/>
				{canPlay && focused && (
					<TogetherBanner
						userId={userId}
						chatId={chatId}
						onOpen={() => {
							Keyboard.dismiss();
							setSheet("together");
						}}
					/>
				)}
				{ready && <PinnedBar chatId={chatId} />}
				<View className="flex-1">
					<ConversationWallpaper
						theme={theme}
						{...appearance}
						animate
						still={!focused || !!settingsOpen}
					/>
					{ready && otherParticipant && (
						<MomentsStrip
							chatId={chatId}
							onOpen={() => {
								Keyboard.dismiss();
								setSheet("moments");
							}}
						/>
					)}
					{senderId && (firstPage.data || hasLocalMessages) ? (
						<MessageList
							key={`messages:${chatId}`}
							initialMessages={initialMessages}
							senderId={senderId}
							chatId={chatId}
							initialHasMore={firstPage.data?.hasMore ?? false}
							cursor={firstPage.data?.nextCursor}
							participantNames={participantNames}
							participantPhotos={participantPhotos}
							otherName={name || "yourself"}
							otherImage={image}
							selectedMessageId={
								actionTarget && actionTarget.message.id !== revealedMessageId
									? actionTarget.message.id
									: undefined
							}
							onOpenActions={openMessageActions}
						/>
					) : failed ? (
						<EmptyState
							icon="cloud-offline-outline"
							title="Couldn't load this conversation"
							description="Check your connection, then try again."
						>
							<Button
								label="Try again"
								compact
								pending={chat.isFetching || firstPage.isFetching}
								onPress={() => {
									void chat.refetch();
									void firstPage.refetch();
								}}
							/>
						</EmptyState>
					) : (
						<View
							accessibilityRole="progressbar"
							className="flex-1 items-center justify-center gap-3"
						>
							<ActivityIndicator color={colors.accent} />
							<Text variant="caption" tone="muted">
								Loading conversation…
							</Text>
						</View>
					)}
				</View>
				{drawing && canPlay && senderId && (
					<DrawingPad
						chatId={chatId}
						senderId={senderId}
						onClose={() => setDrawing(false)}
					/>
				)}
				{senderId && (chat.data || listChat) && (
					<MessageComposer
						key={`composer:${chatId}`}
						userId={userId}
						chatId={chatId}
						senderId={senderId}
						initialBlocked={chat.data?.isBlocked ?? listChat?.isBlocked}
						quickEmoji={
							preference?.hideQuickEmoji
								? null
								: (preference?.quickEmoji ?? "👍")
						}
						sendOnEnter={preference?.sendOnEnter}
						chatActions={chatActions}
						gamePanelOpen={drawing}
						onOpenExpressions={() => setDrawing(false)}
					/>
				)}
				<KeyboardSpacer />
				{settingsOpen !== null && (
					<ConversationSettings
						visible={settingsOpen}
						name={name || "Conversation"}
						image={image}
						preference={{
							pinned: false,
							muted: false,
							...preference,
							theme,
							wallpaper: appearance.wallpaper,
							wallpaperImage: appearance.image,
							wallpaperThumbhash: appearance.thumbhash,
							wallpaperDim: appearance.dim,
						}}
						sharedImage={appearance.sharedImage}
						backgroundPhotoId={chat.data?.background?.photoId}
						themeSaving={!!pendingTheme || backgroundSaving}
						onBackground={(change: ChatBackgroundChange) =>
							void saveBackground(() =>
								setSharedBackground.mutateAsync({ chatId, ...change }),
							)
						}
						onBackgroundPhoto={(uri, dim) =>
							saveBackground(() => uploadWallpaperPhoto(chatId, uri, dim))
						}
						chat={menuChat}
						onSearch={
							ready
								? () =>
										pushOnce(`search:${chatId}`, () =>
											router.push({
												pathname: "/chat/[chatId]/search",
												params: { chatId },
											}),
										)
								: undefined
						}
						onShared={
							ready
								? () =>
										pushOnce(`shared:${chatId}`, () =>
											router.push({
												pathname: "/message-library",
												params: { view: "shared", chatId },
											}),
										)
								: undefined
						}
						onUpdate={updateChat}
						onClose={() => setSettingsOpen(false)}
						peerUserId={otherParticipant?.user.id}
						nickname={otherParticipant?.nickname ?? null}
						theirNickname={sender?.nicknameByOthers ?? null}
						onNickname={
							otherParticipant ? () => setSheet("nickname") : undefined
						}
						onMoments={otherParticipant ? () => setSheet("moments") : undefined}
						onScheduled={ready ? () => setSheet("scheduled") : undefined}
					/>
				)}
				{(sheet === "together" || sheet === "widget") && canPlay && (
					<TogetherSheet
						key={chatId + sheet}
						mode={sheet}
						chatId={chatId}
						userId={userId}
						name={name || "your partner"}
						onClose={() => setSheet(null)}
					/>
				)}
				{sheet === "knock" && canPlay && (
					<SecretKnockSheet
						chatId={chatId}
						peerName={name || "your partner"}
						onClose={() => setSheet(null)}
					/>
				)}
				<MomentsSheet
					chatId={chatId}
					visible={sheet === "moments"}
					onClose={() => setSheet(null)}
				/>
				<ScheduledList
					chatId={chatId}
					visible={sheet === "scheduled"}
					onClose={() => setSheet(null)}
				/>
				{otherParticipant && (
					<NicknameSheet
						key={otherParticipant.nickname ?? ""}
						visible={sheet === "nickname"}
						chatId={chatId}
						userId={otherParticipant.user.id}
						realName={realName ?? "them"}
						nickname={otherParticipant.nickname ?? null}
						onClose={() => setSheet(null)}
					/>
				)}
				{senderId && info && (
					<MessageInfoSheet
						message={info.message}
						visible={info.open}
						currentUserId={senderId}
						participantNames={participantNames}
						onClose={() =>
							setInfo((current) => current && { ...current, open: false })
						}
						onClosed={() => setInfo(null)}
					/>
				)}
				{locationOpen && !menuChat?.isBlocked && (
					<LiveLocationSheet
						userId={userId}
						chatId={chatId}
						ownUser={{
							name: session?.user.name ?? "You",
							image: session?.user.image ?? null,
						}}
						peerUser={{
							name: name || "Friend",
							image,
						}}
						onClose={() => setLocationOpen(false)}
					/>
				)}
				<EffectOverlay />
				{senderId && actionTarget && (
					<MessageActions
						target={actionTarget}
						currentUserId={senderId}
						participantNames={participantNames}
						onRevealMessage={() =>
							setRevealedMessageId(actionTarget?.message.id ?? null)
						}
						onInfo={(message) => {
							Keyboard.dismiss();
							setInfo({ message, open: true });
						}}
						onClose={() => {
							setRevealedMessageId(null);
							setActionTarget(null);
						}}
					/>
				)}
			</View>
		</ConversationThemeScope>
	);
}
