import Ionicons from "@expo/vector-icons/Ionicons";
import type { ChatBackgroundChange } from "@wave/db/schemas/chat-background";
import {
	animatedChatThemeNames,
	isAnimatedChatTheme,
} from "@wave/db/schemas/chat-themes";
import {
	type Chat,
	type ChatPreference,
	chatThemes,
	chatWallpapers,
	type QuickEmoji,
	quickEmojiChoices,
} from "@wave/state";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import {
	Platform,
	ScrollView,
	Switch,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Sheet, type SheetAction } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { deleteCapture } from "@/lib/camera-editing";
import { wallpaperNames } from "@/lib/chat-appearance";
import { chatThemeArt } from "@/lib/chat-theme-art";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import AnimatedThemeBackdrop from "./AnimatedThemeBackdrop";
import ChatGallery from "./ChatGallery";
import ConversationWallpaper from "./ConversationWallpaper";
import PeerAbout from "./PeerAbout";
import { useChatMenuActions } from "./useChatMenuActions";

const DEFAULT_DIM = 0.2;
const DIM_LEVELS = [
	{ label: "Clear", value: 0 },
	{ label: "Soft", value: DEFAULT_DIM },
	{ label: "Dim", value: 0.45 },
];

function Swatch({
	label,
	selected,
	disabled,
	onPress,
	children,
}: {
	label: string;
	selected: boolean;
	disabled?: boolean;
	onPress: () => void;
	children: ReactNode;
}) {
	const { colors } = useTheme();
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ selected }}
			disabled={disabled}
			onPress={onPress}
			style={{ width: "23%" }}
		>
			<View
				className="h-12 items-center justify-center overflow-hidden rounded-xl border"
				style={{ borderColor: selected ? colors.accent : colors.border }}
			>
				{children}
				{selected && (
					<View className="absolute top-1 right-1 h-[17px] w-[17px] items-center justify-center rounded-full bg-foreground">
						<Ionicons name="checkmark" size={12} color={colors.background} />
					</View>
				)}
			</View>
			<Text variant="meta" numberOfLines={1} className="mt-1 text-center">
				{label}
			</Text>
		</PressableScale>
	);
}

function SettingRow({
	action,
	divided,
	onPress,
}: {
	action: SheetAction;
	divided: boolean;
	onPress: () => void;
}) {
	const { colors } = useTheme();
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityState={{ disabled: action.disabled }}
			disabled={action.disabled}
			onPress={onPress}
			style={{ opacity: action.disabled ? 0.4 : 1 }}
		>
			<View
				className={`flex-row items-center gap-3 px-4 py-3.5 ${
					divided ? "border-border border-t" : ""
				}`}
			>
				<Ionicons
					name={action.icon}
					size={20}
					color={action.destructive ? colors.danger : colors.foreground}
				/>
				<Text variant="body" tone={action.destructive ? "danger" : "default"}>
					{action.label}
				</Text>
			</View>
		</PressableScale>
	);
}

export default function ConversationSettings({
	visible,
	name,
	image,
	preference,
	themeSaving,
	sharedImage,
	backgroundPhotoId,
	onBackground,
	onBackgroundPhoto,
	chat,
	onSearch,
	onShared,
	onUpdate,
	onClose,
	peerUserId,
	nickname,
	theirNickname,
	onNickname,
	onMoments,
	onScheduled,
}: {
	peerUserId?: string;
	nickname?: string | null;
	/** What they call you; nicknames are visible to both people. */
	theirNickname?: string | null;
	onNickname?: () => void;
	onMoments?: () => void;
	onScheduled?: () => void;
	visible: boolean;
	name: string;
	image: string | null;
	preference?: ChatPreference;
	themeSaving: boolean;
	sharedImage?: string;
	backgroundPhotoId?: string | null;
	onBackground: (change: ChatBackgroundChange) => void;
	onBackgroundPhoto: (uri: string, dim?: number) => Promise<void>;
	chat?: Chat | null;
	onSearch?: () => void;
	onShared?: () => void;
	onUpdate: (change: Partial<ChatPreference>) => void;
	onClose: () => void;
}) {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const theme = preference?.theme ?? "wave";
	const wallpaper = preference?.wallpaper;
	const quickEmoji = preference?.quickEmoji ?? "👍";
	const menu = useChatMenuActions({
		chat: chat ?? null,
		preference,
		onUpdate,
		leaveOnRemove: true,
	});
	// Navigation and confirmations run once this sheet has finished closing,
	// so the next screen never fights the dismissal animation.
	const pendingAction = useRef<(() => void) | null>(null);
	const runAfterClose = (fn: () => void) => {
		pendingAction.current = fn;
		onClose();
	};
	const quickActions: SheetAction[] = [
		...(onSearch
			? [
					{
						label: "Search messages",
						icon: "search" as const,
						onPress: () => runAfterClose(onSearch),
					},
				]
			: []),
		...(onShared
			? [
					{
						label: "Shared media and links",
						icon: "images-outline" as const,
						onPress: () => runAfterClose(onShared),
					},
				]
			: []),
	];
	const togetherActions: SheetAction[] = [
		...(onNickname
			? [
					{
						label: nickname ? `Nickname · ${nickname}` : "Set a nickname",
						icon: "pricetag-outline" as const,
						onPress: () => runAfterClose(onNickname),
					},
					...(theirNickname
						? [
								{
									label: `${name.split(" ")[0] || name} calls you “${theirNickname}”`,
									icon: "heart-circle-outline" as const,
									onPress: () => runAfterClose(onNickname),
								},
							]
						: []),
				]
			: []),
		...(onMoments
			? [
					{
						label: "Anniversary and countdowns",
						icon: "heart-outline" as const,
						onPress: () => runAfterClose(onMoments),
					},
				]
			: []),
		...(onScheduled
			? [
					{
						label: "Scheduled messages",
						icon: "time-outline" as const,
						onPress: () => runAfterClose(onScheduled),
					},
				]
			: []),
	];
	const [choosingPhoto, setChoosingPhoto] = useState(false);
	const choosePhoto = () => {
		if (Platform.OS === "web") {
			toast.error("Photo wallpapers are available in the Wave app.");
			return;
		}
		setChoosingPhoto(true);
	};
	const applyPhoto = async (uri: string, cacheUri?: string) => {
		try {
			await onBackgroundPhoto(uri, preference?.wallpaperDim);
		} catch {
			toast.error("Could not use this photo.");
		} finally {
			if (cacheUri) deleteCapture(cacheUri);
		}
	};
	const select = (change: Partial<ChatPreference>) => {
		haptics.tap();
		onUpdate(change);
	};
	return (
		<>
			<Sheet
				inline
				visible={visible}
				onClose={onClose}
				onClosed={() => {
					const fn = pendingAction.current;
					pendingAction.current = null;
					fn?.();
				}}
			>
				<ScrollView
					style={{ maxHeight: height - insets.top - insets.bottom - 52 }}
					contentContainerStyle={{ gap: 18, paddingBottom: 4 }}
					showsVerticalScrollIndicator={false}
				>
					<View className="flex-row items-center gap-3">
						<Avatar name={name} image={image} size="sm" />
						<View className="flex-1">
							<Text variant="title" accessibilityRole="header">
								Chat settings
							</Text>
							<Text variant="caption" tone="muted" numberOfLines={1}>
								{name}
							</Text>
						</View>
						<IconButton
							icon="close"
							label="Close chat settings"
							onPress={onClose}
						/>
					</View>
					{peerUserId && <PeerAbout userId={peerUserId} name={name} />}
					{togetherActions.length > 0 && (
						<View className="gap-2">
							<Text variant="label" accessibilityRole="header">
								Together
							</Text>
							<View className="overflow-hidden rounded-2xl bg-raised">
								{togetherActions.map((action, index) => (
									<SettingRow
										key={action.label}
										action={action}
										divided={index > 0}
										onPress={action.onPress}
									/>
								))}
							</View>
						</View>
					)}
					{quickActions.length > 0 && (
						<View className="gap-2">
							<Text variant="label" accessibilityRole="header">
								Actions
							</Text>
							<View className="overflow-hidden rounded-2xl bg-raised">
								{quickActions.map((action, index) => (
									<SettingRow
										key={action.label}
										action={action}
										divided={index > 0}
										onPress={action.onPress}
									/>
								))}
							</View>
						</View>
					)}
					{menu.actions.length > 0 && (
						<View className="gap-2">
							<Text variant="label" accessibilityRole="header">
								Conversation
							</Text>
							<View className="overflow-hidden rounded-2xl bg-raised">
								{menu.actions.map((action, index) => (
									<SettingRow
										key={action.label}
										action={action}
										divided={index > 0}
										onPress={
											action.destructive
												? () => runAfterClose(action.onPress)
												: action.onPress
										}
									/>
								))}
							</View>
						</View>
					)}
					<View
						className="min-h-32 justify-center gap-2 overflow-hidden rounded-2xl border border-border px-4 py-4"
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
					>
						<ConversationWallpaper
							theme={theme}
							wallpaper={wallpaper}
							image={preference?.wallpaperImage}
							thumbhash={preference?.wallpaperThumbhash}
							dim={preference?.wallpaperDim}
							sharedImage={sharedImage}
							animate
							still={!visible}
						/>
						<View className="self-start rounded-2xl rounded-bl-sm bg-raised px-3 py-1">
							<Text variant="caption">Hey!</Text>
						</View>
						<View
							className="self-end rounded-2xl rounded-br-sm px-3 py-1"
							style={{ backgroundColor: colors.bubbleOwn }}
						>
							<Text
								variant="caption"
								style={{ color: colors.bubbleOwnForeground }}
							>
								{preference?.hideQuickEmoji ? "Sounds good!" : quickEmoji}
							</Text>
						</View>
					</View>
					<View className="gap-2">
						<View className="flex-row items-center justify-between gap-2">
							<Text variant="heading" accessibilityRole="header">
								Chat theme
							</Text>
							{themeSaving && (
								<Text
									variant="meta"
									tone="muted"
									accessibilityLiveRegion="polite"
								>
									Saving theme…
								</Text>
							)}
						</View>
						{theme !== "wave" && (
							<PressableScale
								accessibilityRole="button"
								accessibilityState={{ disabled: themeSaving }}
								disabled={themeSaving}
								onPress={() => select({ theme: "wave" })}
								className="min-h-12 flex-row items-center gap-3 rounded-2xl bg-raised px-3 py-2"
							>
								<Ionicons
									name="contrast-outline"
									size={20}
									color={colors.accent}
								/>
								<View className="flex-1">
									<Text variant="label">Use app theme</Text>
									<Text variant="meta" tone="muted">
										Resets the chat background for both of you
									</Text>
								</View>
							</PressableScale>
						)}
						<View className="flex-row flex-wrap justify-between gap-y-3">
							{chatThemes.filter(isAnimatedChatTheme).map((choice) => {
								const selected = choice === theme;
								const art = chatThemeArt[choice];
								return (
									<PressableScale
										key={choice}
										accessibilityRole="button"
										accessibilityLabel={animatedChatThemeNames[choice]}
										accessibilityHint={art.motion}
										accessibilityState={{ selected, disabled: themeSaving }}
										disabled={themeSaving}
										onPress={() => select({ theme: choice })}
										style={{
											width: "48.5%",
											borderRadius: 16,
											borderWidth: 1,
											borderColor: selected ? colors.accent : colors.border,
											backgroundColor: selected
												? colors.accentSoft
												: colors.surface,
											overflow: "hidden",
										}}
									>
										<View className="h-24 overflow-hidden bg-raised">
											<AnimatedThemeBackdrop theme={choice} still />
											<View className="absolute top-2 right-2 h-6 w-6 items-center justify-center rounded-full bg-black/75">
												<Ionicons
													name={selected ? "checkmark" : "sparkles"}
													size={13}
													color="#FFFFFF"
												/>
											</View>
										</View>
										<View className="gap-0.5 px-2.5 py-2">
											<Text variant="label">
												{animatedChatThemeNames[choice]}
											</Text>
											<Text variant="meta" tone="muted">
												{art.motion}
											</Text>
										</View>
									</PressableScale>
								);
							})}
						</View>
					</View>
					<View className="gap-2">
						<Text variant="label" accessibilityRole="header">
							Background
						</Text>
						<Text variant="caption" tone="muted">
							Background changes apply to everyone in this chat.
						</Text>
						<View className="flex-row flex-wrap justify-between gap-y-3">
							{[undefined, ...chatWallpapers]
								.filter((choice) => choice !== "photo" || Platform.OS !== "web")
								.map((choice) => (
									<Swatch
										key={choice ?? "theme"}
										label={choice ? wallpaperNames[choice] : "Theme"}
										selected={choice === wallpaper}
										disabled={themeSaving}
										onPress={() => {
											if (choice === "photo") {
												if (wallpaper !== "photo") choosePhoto();
											} else {
												haptics.tap();
												onBackground({ style: choice ?? "theme" });
											}
										}}
									>
										<ConversationWallpaper
											theme={theme}
											wallpaper={choice}
											image={preference?.wallpaperImage}
											thumbhash={preference?.wallpaperThumbhash}
											dim={preference?.wallpaperDim}
											sharedImage={sharedImage}
											still
										/>
									</Swatch>
								))}
						</View>
						{wallpaper === "photo" &&
							(sharedImage || preference?.wallpaperImage) && (
								<View className="flex-row items-center gap-2">
									<PressableScale
										accessibilityRole="button"
										onPress={() => choosePhoto()}
										disabled={themeSaving}
										style={{
											height: 34,
											paddingHorizontal: 12,
											borderRadius: 17,
											justifyContent: "center",
											backgroundColor: colors.raised,
										}}
									>
										<Text variant="label">Change photo</Text>
									</PressableScale>
									<View className="flex-1" />
									{DIM_LEVELS.map((level) => {
										const selected =
											Math.abs(
												(preference?.wallpaperDim ?? DEFAULT_DIM) - level.value,
											) < 0.01;
										return (
											<PressableScale
												key={level.label}
												accessibilityRole="radio"
												accessibilityLabel={`${level.label} dimming`}
												accessibilityState={{ selected, disabled: themeSaving }}
												disabled={themeSaving}
												onPress={() => {
													if (backgroundPhotoId) {
														onBackground({
															photoId: backgroundPhotoId,
															dim: level.value,
														});
													} else if (preference?.wallpaperImage) {
														void onBackgroundPhoto(
															preference.wallpaperImage,
															level.value,
														);
													}
												}}
												style={{
													height: 34,
													paddingHorizontal: 10,
													borderRadius: 17,
													justifyContent: "center",
													borderWidth: 1,
													borderColor: selected ? colors.accent : colors.border,
													backgroundColor: selected
														? colors.accentSoft
														: "transparent",
												}}
											>
												<Text
													variant="meta"
													tone={selected ? "accent" : "muted"}
												>
													{level.label}
												</Text>
											</PressableScale>
										);
									})}
								</View>
							)}
					</View>
					<View className="gap-2">
						<Text variant="label" accessibilityRole="header">
							Composer
						</Text>
						{[
							{
								label: "Quick emoji button",
								enabled: !preference?.hideQuickEmoji,
								update: (enabled: boolean) =>
									select({ hideQuickEmoji: !enabled }),
							},
							{
								label: "Send with Enter",
								enabled: !!preference?.sendOnEnter,
								update: (enabled: boolean) => select({ sendOnEnter: enabled }),
							},
						].map(({ label, enabled, update }) => (
							<View
								key={label}
								className="flex-row items-center justify-between rounded-xl bg-raised px-3 py-1"
							>
								<Text variant="label" className="shrink">
									{label}
								</Text>
								<Switch
									accessibilityLabel={label}
									value={enabled}
									onValueChange={update}
									trackColor={{ true: colors.bubbleOwn, false: colors.border }}
								/>
							</View>
						))}
					</View>
					{!preference?.hideQuickEmoji && (
						<View className="gap-2">
							<Text variant="label" accessibilityRole="header">
								Quick emoji
							</Text>
							<View className="flex-row gap-1">
								{(Object.keys(quickEmojiChoices) as QuickEmoji[]).map(
									(emoji) => {
										const selected = emoji === quickEmoji;
										return (
											<PressableScale
												key={emoji}
												accessibilityRole="button"
												accessibilityLabel={quickEmojiChoices[emoji]}
												accessibilityState={{ selected }}
												onPress={() => select({ quickEmoji: emoji })}
												style={{
													flex: 1,
													borderRadius: 14,
													minHeight: 44,
													alignItems: "center",
													justifyContent: "center",
													borderWidth: 1,
													borderColor: selected ? colors.accent : colors.border,
													backgroundColor: selected
														? colors.accentSoft
														: colors.background,
												}}
											>
												<Text style={{ fontSize: 22, lineHeight: 30 }}>
													{emoji}
												</Text>
											</PressableScale>
										);
									},
								)}
							</View>
						</View>
					)}
					<Text variant="caption" tone="muted">
						Saved for this conversation on this device.
					</Text>
				</ScrollView>
			</Sheet>
			{choosingPhoto && (
				<ChatGallery
					gifOnly={false}
					photoOnly
					onClose={() => setChoosingPhoto(false)}
					onPick={(media, cacheUri) => {
						setChoosingPhoto(false);
						if (media.kind !== "image") {
							if (cacheUri) deleteCapture(cacheUri);
							toast.error("Choose a photo for the background.");
							return;
						}
						haptics.tap();
						void applyPhoto(media.uri, cacheUri);
					}}
				/>
			)}
			<ConfirmDialog
				visible={menu.confirmation !== null}
				pending={menu.busy}
				title={
					menu.confirmation === "remove"
						? "Remove conversation?"
						: `Block ${name}?`
				}
				description={
					menu.confirmation === "remove"
						? "Hides this chat from your list. Reopening it or receiving a new message brings it back. The other person's messages are not deleted."
						: "You won't be able to send each other messages. You can unblock this person from the conversation menu."
				}
				confirmLabel={menu.confirmation === "remove" ? "Remove" : "Block"}
				onCancel={menu.cancelConfirmation}
				onConfirm={menu.confirm}
			/>
		</>
	);
}
