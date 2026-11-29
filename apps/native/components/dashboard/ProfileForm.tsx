import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { TextField } from "@/components/ui/TextField";
import { authClient } from "@/lib/auth-client";
import { trpc } from "@/lib/trpc-client";

export default function ProfileForm({ initialName }: { initialName: string }) {
	const utils = trpc.useUtils();
	const [name, setName] = useState(initialName);
	const [savedName, setSavedName] = useState(initialName);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const trimmed = name.trim();
	const save = async () => {
		if (pending || trimmed === savedName) return;
		setError(null);
		setSaved(false);
		if (trimmed.length < 2 || trimmed.length > 80) {
			setError("Use a name between 2 and 80 characters.");
			return;
		}
		setPending(true);
		try {
			const result = await authClient.updateUser({ name: trimmed });
			if (result.error) {
				setError(
					result.error.message || "Could not save your name. Please try again.",
				);
				return;
			}
			setName(trimmed);
			setSavedName(trimmed);
			setSaved(true);
			void utils.user.me.invalidate();
		} catch {
			setError("Could not save your name. Please try again.");
		} finally {
			setPending(false);
		}
	};
	return (
		<View className="gap-3">
			<TextField
				label="Display name"
				autoComplete="name"
				textContentType="name"
				maxLength={80}
				value={name}
				editable={!pending}
				returnKeyType="done"
				onSubmitEditing={() => void save()}
				onChangeText={(value) => {
					setName(value);
					setSaved(false);
					setError(null);
				}}
				error={error}
			/>
			<View className="flex-row items-center gap-3 pt-1">
				<Button
					label="Save changes"
					pendingLabel="Saving…"
					compact
					pending={pending}
					disabled={trimmed === savedName}
					onPress={() => void save()}
				/>
				{saved && (
					<Animated.View entering={FadeIn.duration(200)}>
						<Text variant="caption" tone="accent" accessibilityRole="alert">
							Saved
						</Text>
					</Animated.View>
				)}
			</View>
		</View>
	);
}
