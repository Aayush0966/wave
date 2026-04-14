import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { unlock, useAppLock } from "@/lib/app-lock";
import { useTheme } from "@/lib/theme";

/** Covers everything until you unlock with your face, fingerprint or phone PIN. */
export default function AppLockGate({ active }: { active: boolean }) {
	const { colors } = useTheme();
	const enabled = useAppLock((state) => state.enabled);
	const locked = useAppLock((state) => state.locked);
	const authenticating = useAppLock((state) => state.authenticating);
	const showing = active && enabled !== false && locked;

	// Ask straight away when the lock appears, the way phone banking apps do.
	useEffect(() => {
		if (showing && enabled) void unlock();
	}, [showing, enabled]);

	if (!showing) return null;
	return (
		<View
			style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
			className="items-center justify-center gap-4 px-10"
			accessibilityViewIsModal
		>
			{enabled && (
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
					<Button
						label="Unlock"
						pending={authenticating}
						onPress={() => void unlock()}
					/>
				</>
			)}
		</View>
	);
}
