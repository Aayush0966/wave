import { router, Stack } from "expo-router";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotFoundScreen() {
	return (
		<View className="flex-1 justify-center bg-background">
			<Stack.Screen options={{ headerShown: false }} />
			<EmptyState
				icon="compass-outline"
				title="This screen doesn't exist"
				description="The link may be old, or the conversation was removed."
			>
				<Button
					label="Go to chats"
					compact
					onPress={() => router.replace("/")}
				/>
			</EmptyState>
		</View>
	);
}
