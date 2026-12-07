import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { unlock, useAppLock } from "@/lib/app-lock";
import { useTheme } from "@/lib/theme";

/** Covers everything until you unlock with your face, fingerprint or phone PIN. */
export default function AppLockGate() {
	const { colors } = useTheme();
	const enabled = useAppLock((state) => state.enabled);
	const authenticating = useAppLock((state) => state.authenticating);
	const foreground = useAppLock((state) => state.foreground);
	const error = useAppLock((state) => state.error);
	const asked = useRef(false);

	useEffect(() => {
		if (enabled && foreground && !asked.current) {
			asked.current = true;
			void unlock();
		}
	}, [enabled, foreground]);

	return (
		<View
			style={{ flex: 1, backgroundColor: colors.background }}
			className="items-center justify-center gap-4 px-10"
			accessibilityViewIsModal
		>
			{enabled ? (
				<>
					<View className="h-16 w-16 items-center justify-center rounded-full bg-accent-soft">
						<Ionicons name="lock-closed" size={28} color={colors.accentInk} />
					</View>
					<Text variant="title" className="text-center">
						Wave is locked
					</Text>
					<Text variant="body" tone="muted" className="text-center">
						Unlock with your face, fingerprint or phone PIN.
					</Text>
					{error && (
						<Text variant="caption" tone="danger" accessibilityRole="alert">
							{error}
						</Text>
					)}
					<Button
						label="Unlock"
						pending={authenticating}
						onPress={() => void unlock()}
					/>
				</>
			) : (
				<ActivityIndicator
					color={colors.accent}
					accessibilityLabel="Loading app lock"
				/>
			)}
		</View>
	);
}
