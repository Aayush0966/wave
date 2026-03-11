import { Image } from "expo-image";
import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Avatar } from "@/components/ui/Avatar";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useMemories } from "@/hooks/useMemories";
import { mediaSource } from "@/lib/chat-media";
import { haptics } from "@/lib/haptics";
import { pushOnce } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";

const CARD_WIDTH = 116;
const CARD_HEIGHT = 156;

/** "On this day" cards: what you and someone shared a month, a few months or years ago. */
export default function MemoriesRail() {
	const { colors } = useTheme();
	const memories = useMemories();
	const groups = memories.data ?? [];
	if (!groups.length) return null;
	return (
		<Animated.View
			entering={FadeInDown.duration(260).easing(Easing.out(Easing.cubic))}
			className="gap-2 pb-3"
		>
			<View className="flex-row items-baseline justify-between px-5">
				<Text variant="label" accessibilityRole="header">
					On this day
				</Text>
				<Text variant="meta" tone="subtle">
					{groups.length} {groups.length === 1 ? "memory" : "memories"}
				</Text>
			</View>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}
			>
				{groups.map((group, index) => {
					const cover = group.items.find(
						(item) => item.messageType === "IMAGE" && item.attachmentUrl,
					);
					const note = group.items.find((item) => item.content)?.content;
					return (
						<Animated.View
							key={group.key}
							entering={FadeInDown.delay(60 + index * 50).duration(240)}
						>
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
									width: CARD_WIDTH,
									height: CARD_HEIGHT,
									borderRadius: 20,
									overflow: "hidden",
									backgroundColor: colors.raised,
								}}
							>
								{cover?.attachmentUrl ? (
									<Image
										source={mediaSource(cover.attachmentUrl)}
										contentFit="cover"
										transition={200}
										style={{ position: "absolute", inset: 0 }}
									/>
								) : (
									<View
										className="absolute inset-0 justify-center px-3"
										style={{ backgroundColor: colors.accentSoft }}
									>
										<Text
											variant="caption"
											numberOfLines={5}
											style={{ color: colors.accentInk, fontStyle: "italic" }}
										>
											“{note ?? "…"}”
										</Text>
									</View>
								)}
								<Svg
									width={CARD_WIDTH}
									height={CARD_HEIGHT}
									style={{ position: "absolute" }}
								>
									<Defs>
										<LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
											<Stop offset="0.45" stopColor="#000" stopOpacity="0" />
											<Stop offset="1" stopColor="#000" stopOpacity="0.65" />
										</LinearGradient>
									</Defs>
									<Rect
										width={CARD_WIDTH}
										height={CARD_HEIGHT}
										fill="url(#shade)"
									/>
								</Svg>
								<View className="absolute top-2 left-2">
									<View
										style={{
											borderRadius: 999,
											borderWidth: 2,
											borderColor: colors.accent,
											padding: 1,
										}}
									>
										<Avatar
											name={group.peer?.name ?? "?"}
											image={group.peer?.image ?? null}
											size="sm"
										/>
									</View>
								</View>
								<View className="absolute right-2 bottom-2 left-2">
									<Text
										variant="meta"
										numberOfLines={2}
										style={{ color: "#FFFFFF" }}
									>
										{group.label}
									</Text>
									<Text
										variant="meta"
										numberOfLines={1}
										style={{ color: "rgba(255,255,255,0.75)" }}
									>
										{group.peer?.name ?? ""}
									</Text>
								</View>
							</PressableScale>
						</Animated.View>
					);
				})}
			</ScrollView>
		</Animated.View>
	);
}
