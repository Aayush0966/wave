import { Stack } from "expo-router";
import { useEffect } from "react";
import { useChatList } from "@/hooks/useChatList";
import { pusherClient } from "@/lib/pusher-client";

export default function AppLayout() {
	// Realtime for the whole chat list stays mounted on every signed-in screen.
	useChatList();
	// Signing out disconnects realtime; signing back in reconnects it.
	useEffect(() => {
		pusherClient.connect();
	}, []);
	return (
		<Stack screenOptions={{ headerShown: false }}>
			<Stack.Screen name="(tabs)" />
			<Stack.Screen name="chat/[chatId]/index" />
			<Stack.Screen
				name="chat/[chatId]/search"
				options={{ presentation: "modal" }}
			/>
			<Stack.Screen name="new-message" options={{ presentation: "modal" }} />
			<Stack.Screen
				name="media"
				options={{
					presentation: "transparentModal",
					animation: "fade",
				}}
			/>
		</Stack>
	);
}
