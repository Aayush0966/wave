import type { ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { hideSplash } from "@/hooks/useAppStartup";
import { describeError, logError } from "@/lib/logger";

export function RecoveryScreen({
	error,
	retry,
	onBack,
}: ErrorBoundaryProps & { onBack?: () => void }) {
	useEffect(() => {
		hideSplash();
		logError("app", "A screen failed to render", describeError(error));
	}, [error]);

	return (
		<View className="flex-1 items-center justify-center gap-4 bg-background px-8">
			<Text
				accessibilityRole="header"
				className="text-center font-semibold text-foreground text-xl"
			>
				Wave couldn’t open this screen
			</Text>
			<Pressable
				accessibilityRole="button"
				className="rounded-md bg-raised px-5 py-3"
				onPress={() =>
					void retry().catch((cause: unknown) =>
						logError("app", "Screen retry failed", describeError(cause)),
					)
				}
			>
				<Text className="text-foreground">Try again</Text>
			</Pressable>
			{onBack && (
				<Pressable
					accessibilityRole="button"
					className="rounded-md bg-raised px-5 py-3"
					onPress={onBack}
				>
					<Text className="text-foreground">Back to chats</Text>
				</Pressable>
			)}
		</View>
	);
}
