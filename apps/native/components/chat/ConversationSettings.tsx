import Ionicons from "@expo/vector-icons/Ionicons";
import {
	type Chat,
	type ChatPreference,
	chatThemes,
	chatWallpapers,
	type QuickEmoji,
	quickEmojiChoices,
} from "@wave/state";
import type { ReactNode } from "react";
import { useRef } from "react";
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
import {
	conversationColors,
	themeNames,
	wallpaperNames,
} from "@/lib/chat-appearance";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { deleteWallpaperPhoto, pickWallpaperPhoto } from "@/lib/wallpaper";
import ConversationWallpaper from "./ConversationWallpaper";
import type { LocationMode } from "./LiveLocationSheet";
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
	onPress,
	children,
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
	children: ReactNode;
}) {
	const { colors } = useTheme();
	return (
		<PressableScale
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ selected }}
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
	chat,
	onSearch,
	onShared,
	onLocation,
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
	chat?: Chat | null;
	onSearch?: () => void;
	onShared?: () => void;
	onLocation?: (mode: LocationMode) => void;
	onUpdate: (change: Partial<ChatPreference>) => void;
	onClose: () => void;
}) {
	const { dark, colors } = useTheme();
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const theme = preference?.theme ?? "wave";
	const wallpaper = preference?.wallpaper ?? "plain";
	const quickEmoji = preference?.quickEmoji ?? "👍";
	const preview = conversationColors(theme, dark);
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
	const choosePhoto = async () => {
		try {
			const picked = await pickWallpaperPhoto();
			if (!picked) return;
			if ("error" in picked) {
				toast.error(picked.error);
				return;
			}
			const previous = preference?.wallpaperImage;
			select({ wallpaper: "photo", wallpaperImage: picked.uri });
			if (previous && previous !== picked.uri) deleteWallpaperPhoto(previous);
		} catch {
			toast.error("Could not use this photo.");
		}
	};
	const select = (change: Partial<ChatPreference>) => {
		haptics.tap();
		onUpdate(change);
	};
	const locationActions: SheetAction[] = onLocation
		? [
				{
					label: "Share live location",
					icon: "location-outline",
					onPress: () => runAfterClose(() => onLocation("share")),
				},
				{
					label: "View locations on map",
					icon: "map-outline",
					onPress: () => runAfterClose(() => onLocation("map")),
				},
			]
		: [];

	return (
		<>
			<Sheet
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
					{locationActions.length > 0 && (
						<View className="gap-2">
							<Text variant="label" accessibilityRole="header">
								Location
							</Text>
							<View className="overflow-hidden rounded-2xl bg-raised">
								{locationActions.map((action, index) => (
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
						className="items-center gap-1.5 overflow-hidden rounded-2xl border border-border px-4 py-3"
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
					>
						<ConversationWallpaper
							wallpaper={wallpaper}
							image={preference?.wallpaperImage}
							dim={preference?.wallpaperDim}
							animate
						/>
						<View className="self-start rounded-2xl rounded-bl-sm bg-raised px-3 py-1">
							<Text variant="caption">Hey!</Text>
						</View>
						<View
							className="self-end rounded-2xl rounded-br-sm px-3 py-1"
							style={{ backgroundColor: preview.bubbleOwn }}
						>
							<Text
								variant="caption"
								style={{ color: preview.bubbleOwnForeground }}
							>
								{preference?.hideQuickEmoji ? "Sounds good!" : quickEmoji}
							</Text>
						</View>
					</View>
					<View className="gap-2">
						<Text variant="label" accessibilityRole="header">
							Theme
						</Text>
						<View className="flex-row flex-wrap justify-between gap-y-3">
							{chatThemes.map((choice) => {
								const sample = conversationColors(choice, dark);
								return (
									<Swatch
										key={choice}
										label={themeNames[choice]}
										selected={choice === theme}
										onPress={() => select({ theme: choice })}
									>
										<View
											className="absolute inset-0"
											style={{ backgroundColor: sample.accentSoft }}
										/>
										<View
											className="h-5 w-8 rounded-full rounded-br-sm"
											style={{ backgroundColor: sample.bubbleOwn }}
										/>
									</Swatch>
								);
							})}
						</View>
					</View>
					<View className="gap-2">
						<Text variant="label" accessibilityRole="header">
							Background
						</Text>
						<View className="flex-row flex-wrap justify-between gap-y-3">
							{chatWallpapers
								.filter((choice) => choice !== "photo" || Platform.OS !== "web")
								.map((choice) => (
									<Swatch
										key={choice}
										label={wallpaperNames[choice]}
										selected={choice === wallpaper}
										onPress={() =>
											choice === "photo" && !preference?.wallpaperImage
												? void choosePhoto()
												: select({ wallpaper: choice })
										}
									>
										<ConversationWallpaper
											wallpaper={choice}
											image={preference?.wallpaperImage}
											dim={preference?.wallpaperDim}
										/>
									</Swatch>
								))}
						</View>
						{wallpaper === "photo" && preference?.wallpaperImage && (
							<View className="flex-row items-center gap-2">
								<PressableScale
									accessibilityRole="button"
									onPress={() => void choosePhoto()}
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
											(preference.wallpaperDim ?? DEFAULT_DIM) - level.value,
										) < 0.01;
									return (
										<PressableScale
											key={level.label}
											accessibilityRole="radio"
											accessibilityLabel={`${level.label} dimming`}
											accessibilityState={{ selected }}
											onPress={() => select({ wallpaperDim: level.value })}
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
											<Text variant="meta" tone={selected ? "accent" : "muted"}>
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
