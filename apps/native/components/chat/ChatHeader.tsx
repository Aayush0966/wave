import type { CallKind } from "@wave/db/schemas/call.schemas";
import { useChatStore } from "@wave/state";
import { router } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/IconButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import ChatPresence from "./ChatPresence";

export default function ChatHeader({
	chatId,
	senderId,
	name,
	image,
	onSettings,
	onCall,
	peerUserId,
}: {
	peerUserId?: string;
	chatId: string;
	senderId: string | null;
	name: string;
	image: string | null;
	onSettings?: () => void;
	onCall?: (kind: CallKind) => void;
}) {
	const insets = useSafeAreaInsets();
	const online = useChatStore(
		(state) =>
			!!senderId &&
			!!state.presenceByChat[chatId]?.some((id) => id !== senderId),
	);
	return (
		<View
			className="flex-row items-center border-border border-b-hairline bg-background pr-2 pl-1"
			style={{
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
					minWidth: 0,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					minHeight: 44,
				}}
			>
				<Avatar name={name} image={image} size="sm" online={online} />
				<View className="min-w-0 flex-1">
					<Text
						variant="title"
						numberOfLines={1}
						className="text-[22px] leading-[26px]"
					>
						{name}
					</Text>
					{senderId ? (
						<ChatPresence
							chatId={chatId}
							senderId={senderId}
							peerUserId={peerUserId}
						/>
					) : null}
				</View>
			</PressableScale>
			<View className="shrink-0 flex-row items-center">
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
				{onSettings && (
					<IconButton
						icon="information-circle-outline"
						label="Conversation settings"
						onPress={onSettings}
					/>
				)}
			</View>
		</View>
	);
}
