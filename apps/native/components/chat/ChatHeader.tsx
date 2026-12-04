import Ionicons from "@expo/vector-icons/Ionicons";
import type { CallKind } from "@wave/db/schemas/call.schemas";
import { useChatStore } from "@wave/state";
import { router } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useConversationColors } from "@/lib/chat-appearance";
import ChatPresence from "./ChatPresence";

export default function ChatHeader({
	chatId,
	senderId,
	name,
	image,
	onSearch,
	onSettings,
	onOptions,
	onLocation,
	onCall,
}: {
	chatId: string;
	senderId: string | null;
	name: string;
	image: string | null;
	onSearch?: () => void;
	onSettings?: () => void;
	onOptions?: () => void;
	onLocation?: () => void;
	onCall?: (kind: CallKind) => void;
}) {
	const insets = useSafeAreaInsets();
	const colors = useConversationColors();
	const { width, fontScale } = useWindowDimensions();
	const wrapActions = !!onCall && width / fontScale < 400;
	const online = useChatStore(
		(state) =>
			!!senderId &&
			!!state.presenceByChat[chatId]?.some((id) => id !== senderId),
	);
	return (
		<View
			className="flex-row items-center border-border border-b-hairline bg-background pr-2 pl-1"
			style={{
				flexWrap: wrapActions ? "wrap" : "nowrap",
				paddingTop: insets.top + 4,
				paddingBottom: 8,
			}}
		>
			<IconButton
				icon="chevron-back"
				label="Back to chats"
				size={26}
				onPress={() =>
					router.canGoBack() ? router.back() : router.replace("/")
				}
			/>
			<PressableScale
				accessible={!!onSettings}
				accessibilityRole={onSettings ? "button" : undefined}
				accessibilityLabel={
					onSettings ? `Chat settings for ${name}` : undefined
				}
				disabled={!onSettings}
				onPress={onSettings}
				style={{
					flex: 1,
					flexDirection: "row",
					alignItems: "center",
					gap: 10,
					minHeight: 44,
				}}
			>
				<Avatar name={name} image={image} size="sm" online={online} />
				<View className="flex-1">
					<View className="flex-row items-center gap-1">
						<Text variant="heading" numberOfLines={1} className="shrink">
							{name}
						</Text>
						{onSettings && (
							<Ionicons
								name="chevron-down"
								size={13}
								color={colors.accentInk}
							/>
						)}
					</View>
					{senderId ? (
						<ChatPresence chatId={chatId} senderId={senderId} />
					) : null}
				</View>
			</PressableScale>
			<View
				className="flex-row items-center justify-end"
				style={wrapActions && { width: "100%" }}
			>
				{onCall && (
					<>
						<IconButton
							icon="call-outline"
							label="Start voice call"
							onPress={() => onCall("voice")}
						/>
						<IconButton
							icon="videocam-outline"
							label="Start video call"
							onPress={() => onCall("video")}
						/>
					</>
				)}
				{onLocation && (
					<IconButton
						icon="location-outline"
						label="Live location"
						onPress={onLocation}
					/>
				)}
				{onSearch && (
					<IconButton icon="search" label="Search messages" onPress={onSearch} />
				)}
				{onOptions && (
					<IconButton
						icon="ellipsis-horizontal"
						label="Conversation options"
						onPress={onOptions}
					/>
				)}
			</View>
		</View>
	);
}
