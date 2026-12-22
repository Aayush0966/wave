import { Image } from "expo-image";
import { router } from "expo-router";
import { memo } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useMemories } from "@/hooks/useMemories";
import { mediaSource } from "@/lib/chat-media";
import { haptics } from "@/lib/haptics";
import { pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";

function MemoriesRail() {
	const { colors } = useTheme();
	const { width } = useWindowDimensions();
	const size = Math.min(148, Math.floor((width - 56) / 3));
	const memories = useMemories();
	const groups = memories.data;
	if (!groups?.length) return null;
	return (
		<View className="gap-2 pt-1 pb-2">
			<Text variant="title" accessibilityRole="header" className="px-5">
				On this day
			</Text>
			<FlatList
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
				initialNumToRender={4}
				windowSize={3}
				data={groups}
				keyExtractor={(group) => group.key}
				renderItem={({ item: group }) => {
					const cover = group.items.find(
						(item) => item.messageType === "IMAGE" && item.attachmentUrl,
					);
					const note = group.items.find((item) => item.content)?.content;
					return (
						<PressableScale
							accessibilityRole="button"
							accessibilityLabel={`${group.label} with ${group.peer?.name ?? "someone"}`}
							onPress={() => {
								haptics.tap();
								pushOnce(`memories:${group.key}`, () =>
									router.push({
										pathname: "/memories",
										params: { start: group.key },
									}),
								);
							}}
							style={{
								width: size,
								height: size,
								borderRadius: 12,
								overflow: "hidden",
								justifyContent: "center",
								backgroundColor: colors.accentSoft,
							}}
						>
							{cover?.attachmentUrl ? (
								<Image
									source={mediaSource(cover.attachmentUrl)}
									recyclingKey={group.key}
									contentFit="cover"
									transition={100}
									style={{ width: size, height: size }}
								/>
							) : (
								<Text
									variant="caption"
									tone="accent"
									numberOfLines={4}
									className="px-3 italic"
								>
									{note ? `“${note}”` : group.label}
								</Text>
							)}
						</PressableScale>
					);
				}}
			/>
		</View>
	);
}
export default memo(MemoriesRail);
