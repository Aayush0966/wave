import { Stack } from "expo-router";
import { useEffect } from "react";
import { useChatList } from "@/hooks/useChatList";
import { describeError, logError, logInfo } from "@/lib/logger";
import { pusherClient } from "@/lib/pusher-client";

export default function AppLayout() {
	// Realtime for the whole chat list stays mounted on every signed-in screen.
	useChatList();
	// Signing out disconnects realtime; signing back in reconnects it.
	useEffect(() => {
		pusherClient.connect();
		const connection = pusherClient.connection;
		const onStateChange = (states: { previous: string; current: string }) =>
			logInfo("realtime", `Realtime ${states.previous} → ${states.current}`);
		const onError = (error: unknown) =>
			logError("realtime", "Realtime connection error", describeError(error));
		connection.bind("state_change", onStateChange);
		connection.bind("error", onError);
		return () => {
			connection.unbind("state_change", onStateChange);
			connection.unbind("error", onError);
		};
	}, []);
	return (
		<Stack screenOptions={{ headerShown: false }}>
			<Stack.Screen name="(tabs)" />
			<Stack.Screen name="logs" />
			<Stack.Screen
				name="chat/[chatId]/index"
				options={{ animation: "none" }}
				dangerouslySingular={(_name, params) =>
					typeof params?.chatId === "string" ? params.chatId : undefined
				}
			/>
			<Stack.Screen
				name="chat/[chatId]/search"
				options={{ presentation: "modal" }}
			/>
			<Stack.Screen name="new-message" options={{ presentation: "modal" }} />
			<Stack.Screen
				name="message-library"
				options={{ presentation: "modal" }}
			/>
			<Stack.Screen
				name="memories"
				options={{ presentation: "fullScreenModal", animation: "fade" }}
			/>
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
