import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HorizonArt } from "@/components/ui/HorizonArt";
import { Text } from "@/components/ui/Text";
import { ThreadsBackground } from "@/components/ui/ThreadsBackground";
import { WaveMark } from "@/components/ui/WaveMark";
import { useTheme } from "@/lib/theme";

/** Shared frame for sign in and sign up: brand mark, heading, then the form rises in once. */
export function AuthScreen({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: React.ReactNode;
}) {
	const insets = useSafeAreaInsets();
	const { colors, dark } = useTheme();
	return (
		<View style={{ flex: 1, backgroundColor: colors.background }}>
			<ThreadsBackground
				color={colors.accent}
				accent={colors.warning}
				from={colors.background}
				to={colors.background}
				opacity={dark ? 0.4 : 0.28}
				angle={-18}
			/>
			<KeyboardAwareScrollView
				bottomOffset={24}
				keyboardShouldPersistTaps="handled"
				style={{ flex: 1 }}
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: insets.top + 40,
					paddingBottom: insets.bottom + 24,
					paddingHorizontal: 24,
				}}
			>
				<View className="flex-row items-center justify-between">
					<WaveMark />
					<Animated.View entering={FadeInDown.duration(500)}>
						<HorizonArt />
					</Animated.View>
				</View>
				<Animated.View
					entering={FadeInDown.duration(160).easing(Easing.out(Easing.cubic))}
				>
					<View className="mt-10 mb-8 gap-2">
						<Text variant="display" accessibilityRole="header">
							{title}
						</Text>
						<Text variant="body" tone="muted">
							{description}
						</Text>
					</View>
				</Animated.View>
				<Animated.View
					entering={FadeInDown.duration(160).easing(Easing.out(Easing.cubic))}
				>
					{children}
				</Animated.View>
			</KeyboardAwareScrollView>
		</View>
	);
}
