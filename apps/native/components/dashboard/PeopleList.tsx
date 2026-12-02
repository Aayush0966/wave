import Ionicons from "@expo/vector-icons/Ionicons";
import { type Chat, useChatStore } from "@wave/state";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/lib/theme";

export default function PeopleList({ chats }: { chats: Chat[] }) {
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const presence = useChatStore((state) => state.presenceByChat);
	const byPerson = new Map<string, Chat>();
	for (const chat of chats) {
		if (chat.otherUserId && !byPerson.has(chat.otherUserId))
			byPerson.set(chat.otherUserId, chat);
	}
	const contacts = [...byPerson.values()].sort((a, b) =>
		(a.name || "").localeCompare(b.name || ""),
	);
	const term = search.trim().toLocaleLowerCase();
	const visible = contacts.filter((chat) =>
		(chat.name || "").toLocaleLowerCase().includes(term),
	);
	const isOnline = (chat: Chat) =>
		!!presence[chat.id]?.some((id) => id !== chat.participantId);
	return (
		<>
			{contacts.length > 0 && (
				<View className="mb-3">
					<SearchField
						label="Search people"
						placeholder="Search people"
						value={search}
						onChangeText={setSearch}
					/>
				</View>
			)}
			{visible.length ? (
				<View>
					{visible.map((chat, index) => (
						<Animated.View
							key={chat.otherUserId}
							entering={FadeInDown.delay(Math.min(index, 10) * 30)
								.duration(180)
								.easing(Easing.out(Easing.cubic))}
						>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`${chat.name || "Unknown"}, ${chat.blockedByMe ? "blocked" : isOnline(chat) ? "online" : "open conversation"}`}
								onPress={() =>
									router.push({
										pathname: "/chat/[chatId]",
										params: { chatId: chat.id },
									})
								}
								className="-mx-5 flex-row items-center gap-3.5 px-5 py-3 active:bg-raised"
							>
								<Avatar
									name={chat.name || "Unknown"}
									image={chat.image}
									online={isOnline(chat)}
								/>
								<View className="flex-1">
									<Text variant="heading" numberOfLines={1}>
										{chat.name || "Unknown"}
									</Text>
									<Text
										variant="caption"
										tone={
											isOnline(chat) && !chat.blockedByMe ? "accent" : "muted"
										}
									>
										{chat.blockedByMe
											? "Blocked"
											: isOnline(chat)
												? "Online now"
												: "Open conversation"}
									</Text>
								</View>
								<Ionicons
									name="chevron-forward"
									size={18}
									color={colors.subtle}
								/>
							</Pressable>
						</Animated.View>
					))}
				</View>
			) : (
				<EmptyState
					icon="people-outline"
					title={term ? "No people found" : "No conversations yet"}
					description={
						term
							? "Try another name."
							: "Find someone by username and say hello."
					}
				>
					{term ? null : (
						<Button
							label="New message"
							compact
							onPress={() => router.push("/new-message")}
						/>
					)}
				</EmptyState>
			)}
		</>
	);
}
