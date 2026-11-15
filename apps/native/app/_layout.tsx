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
import { useEffect, useMemo } from "react";
import { ActivityIndicator, AppState, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import AppLockGate from "@/components/AppLockGate";
import CallOverlay from "@/components/chat/CallOverlay";
import { Button } from "@/components/ui/Button";
import { RecoveryScreen } from "@/components/ui/RecoveryScreen";
import { Text } from "@/components/ui/Text";
import { ThemeScope } from "@/components/ui/ThemeScope";
import { Toaster } from "@/components/ui/Toaster";
import { hideSplash, useAppStartup } from "@/hooks/useAppStartup";
import { startActivityLogging, useScreenLogging } from "@/lib/activity-log";
import { setAndroidNavigationBar } from "@/lib/android-navigation-bar";
import { startAppLock, useAppLock } from "@/lib/app-lock";
import { callsSupported, listenForCalls } from "@/lib/call-client";
import { flushChatDrafts, loadChatDrafts } from "@/lib/chat-drafts";
import { startDeferredSync } from "@/lib/deferred-sync";
import { describeError, initLogger, logError } from "@/lib/logger";
import { startOutbox } from "@/lib/message-outbox";
import { useAppTheme } from "@/lib/theme";
import type { Palette } from "@/lib/theme-colors";
import { TRPCProvider } from "@/lib/trpc-client";

void SplashScreen.preventAutoHideAsync().catch((error: unknown) =>
	logError("app", "Couldn’t hold splash screen", describeError(error)),
);

void initLogger();
startActivityLogging();
startAppLock();

const navigationTheme = (dark: boolean, colors: Palette): Theme => {
	const base = dark ? DarkTheme : DefaultTheme;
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
	const { session, preferencesReady, status, retry, openSignIn } =
		useAppStartup();
	const userId = session?.user.id;
	const locked = useAppLock((state) => state.locked);
	const showLock = !!session && locked;
	const { dark, colors, landscape } = useAppTheme();
	const navigation = useMemo(
		() => navigationTheme(dark, colors),
		[dark, colors],
	);
	useEffect(() => {
		loadChatDrafts(userId ?? "");
		const stopOutbox = startOutbox(userId ?? "");
		const subscription = AppState.addEventListener("change", (state) => {
			if (state !== "active") flushChatDrafts();
		});
		return () => {
			subscription.remove();
			flushChatDrafts();
			stopOutbox?.();
		};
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
	// Deferred telemetry sync: heartbeat, queued error reports, and a
	// silent update check run only after the app is fully loaded and the
	// device is idle — never during startup.
	useEffect(() => {
		if (status === "ready") startDeferredSync(userId ?? null);
	}, [status, userId]);

	if (!preferencesReady) return null;
	return (
		<GestureHandlerRootView
			style={{ flex: 1, backgroundColor: colors.background }}
			onLayout={hideSplash}
		>
			<ThemeScope dark={dark} colors={colors} landscape={landscape}>
				<StatusBar style={dark ? "light" : "dark"} />
				{status === "ready" ? (
					<KeyboardProvider statusBarTranslucent navigationBarTranslucent>
						<TRPCProvider>
							<ThemeProvider value={navigation}>
								{showLock ? (
									<AppLockGate />
								) : (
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
											<Stack.Screen
												name="(auth)"
												options={{ animation: "fade" }}
											/>
										</Stack.Protected>
									</Stack>
								)}
								<Toaster />
								{!showLock && callsSupported && <CallOverlay />}
							</ThemeProvider>
						</TRPCProvider>
					</KeyboardProvider>
				) : status === "delayed" ? (
					<View className="flex-1 items-center justify-center gap-3 px-8">
						<Text variant="title">Wave is taking too long to start</Text>
						<Text variant="body" tone="muted" className="text-center">
							Couldn’t check your session. Check your connection and try again.
						</Text>
						<Button label="Retry" onPress={retry} />
						<Button
							label="Open sign-in"
							variant="secondary"
							onPress={openSignIn}
						/>
					</View>
				) : (
					<View className="flex-1 items-center justify-center gap-4">
						<ActivityIndicator
							accessibilityLabel="Opening Wave"
							color={colors.accent}
						/>
					</View>
				)}
			</ThemeScope>
		</GestureHandlerRootView>
	);
}
