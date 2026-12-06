import "../global.css";
import {
	DarkTheme,
	DefaultTheme,
	Stack,
	type Theme,
	ThemeProvider,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import AppLockGate from "@/components/AppLockGate";
import CallOverlay from "@/components/chat/CallOverlay";
import NativeUpdatePrompt from "@/components/settings/NativeUpdatePrompt";
import { Button } from "@/components/ui/Button";
import { RecoveryScreen } from "@/components/ui/RecoveryScreen";
import { Text } from "@/components/ui/Text";
import { Toaster } from "@/components/ui/Toaster";
import { hideSplash, useAppStartup } from "@/hooks/useAppStartup";
import { startActivityLogging, useScreenLogging } from "@/lib/activity-log";
import { setAndroidNavigationBar } from "@/lib/android-navigation-bar";
import { startAppLock } from "@/lib/app-lock";
import { callsSupported, listenForCalls } from "@/lib/call-client";
import { loadChatDrafts } from "@/lib/chat-drafts";
import { describeError, initLogger, logError } from "@/lib/logger";
import { startOutbox } from "@/lib/message-outbox";
import { palette, useTheme } from "@/lib/theme";
import { TRPCProvider } from "@/lib/trpc-client";
import { getUpdateLabel } from "@/lib/update-info";

void SplashScreen.preventAutoHideAsync().catch((error: unknown) =>
	logError("app", "Couldn’t hold splash screen", describeError(error)),
);

void initLogger();
startActivityLogging();
startAppLock();

const navigationTheme = (dark: boolean): Theme => {
	const base = dark ? DarkTheme : DefaultTheme;
	const colors = dark ? palette.dark : palette.light;
	return {
		...base,
		colors: {
			...base.colors,
			primary: colors.accent,
			background: colors.background,
			card: colors.surface,
			text: colors.foreground,
			border: colors.border,
			notification: colors.accent,
		},
	};
};

export const ErrorBoundary = RecoveryScreen;

export default function RootLayout() {
	useScreenLogging();
	const {
		session,
		preferencesReady,
		status,
		waitingForSession,
		retry,
		openSignIn,
	} = useAppStartup();
	const userId = session?.user.id;
	const { dark, colors } = useTheme();
	useEffect(() => {
		loadChatDrafts(userId ?? "");
		return startOutbox(userId ?? "");
	}, [userId]);
	useEffect(() => {
		if (!preferencesReady) return;
		void Promise.all([
			SystemUI.setBackgroundColorAsync(colors.background),
			setAndroidNavigationBar(dark ? "dark" : "light"),
		]).catch((error: unknown) =>
			logError("app", "Couldn’t set system appearance", describeError(error)),
		);
	}, [colors.background, dark, preferencesReady]);
	useEffect(() => {
		if (status === "ready" && userId) return listenForCalls(userId);
	}, [status, userId]);

	return (
		<GestureHandlerRootView
			style={{ flex: 1, backgroundColor: colors.background }}
			onLayout={hideSplash}
		>
			<StatusBar style={dark ? "light" : "dark"} />
			{status === "ready" ? (
				<KeyboardProvider statusBarTranslucent navigationBarTranslucent>
					<TRPCProvider>
						<ThemeProvider value={navigationTheme(dark)}>
							<Stack
								screenOptions={{
									headerShown: false,
									contentStyle: { backgroundColor: colors.background },
								}}
							>
								<Stack.Protected guard={!!session}>
									<Stack.Screen name="(app)" />
								</Stack.Protected>
								<Stack.Protected guard={!session}>
									<Stack.Screen name="(auth)" options={{ animation: "fade" }} />
								</Stack.Protected>
							</Stack>
							<Toaster />
							{Platform.OS === "android" && <NativeUpdatePrompt />}
							{callsSupported && <CallOverlay />}
							{/* Above everything, including an incoming call, until you unlock. */}
							<AppLockGate active={!!session} />
						</ThemeProvider>
					</TRPCProvider>
				</KeyboardProvider>
			) : status === "delayed" ? (
				<View className="flex-1 items-center justify-center gap-3 px-8">
					<Text variant="title">Wave is taking too long to start</Text>
					<Text variant="body" tone="muted" className="text-center">
						{waitingForSession
							? "Couldn’t check your session. Check your connection and try again."
							: "Wave couldn’t load everything. You can continue with defaults."}
					</Text>
					<Button
						label={waitingForSession ? "Retry" : "Continue"}
						onPress={retry}
					/>
					{waitingForSession && (
						<Button
							label="Open sign-in"
							variant="secondary"
							onPress={openSignIn}
						/>
					)}
					<Text variant="caption" tone="subtle">
						{getUpdateLabel()}
					</Text>
				</View>
			) : (
				<View className="flex-1 items-center justify-center gap-4">
					<ActivityIndicator
						accessibilityLabel="Opening Wave"
						color={colors.accent}
					/>
					<Text variant="caption" tone="subtle">
						{getUpdateLabel()}
					</Text>
				</View>
			)}
		</GestureHandlerRootView>
	);
}
