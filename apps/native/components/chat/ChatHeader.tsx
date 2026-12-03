import { useChatStore } from "@wave/state";
import { router } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import ChatPresence from "./ChatPresence";

export default function ChatHeader({
	chatId,
	senderId,
	name,
	image,
	onSearch,
	onOptions,
	onLocation,
}: {
	chatId: string;
	senderId: string | null;
	name: string;
	image: string | null;
	onSearch?: () => void;
	onOptions?: () => void;
	onLocation?: () => void;
}) {
	const insets = useSafeAreaInsets();
	const online = useChatStore(
		(state) =>
			!!senderId &&
			!!state.presenceByChat[chatId]?.some((id) => id !== senderId),
	);
	return (
		<View
			className="flex-row items-center gap-1 border-border border-b-hairline bg-background pr-2 pl-1"
			style={{ paddingTop: insets.top + 4, paddingBottom: 8 }}
		>
			<IconButton
				icon="chevron-back"
				label="Back to chats"
				size={26}
				onPress={() =>
					router.canGoBack() ? router.back() : router.replace("/")
				}
			/>
			<View className="flex-1 flex-row items-center gap-3">
				<Avatar name={name} image={image} size="sm" online={online} />
				<View className="flex-1">
					<Text variant="heading" numberOfLines={1} accessibilityRole="header">
						{name}
					</Text>
					{senderId ? (
						<ChatPresence chatId={chatId} senderId={senderId} />
					) : null}
				</View>
			</View>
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
	);
}
