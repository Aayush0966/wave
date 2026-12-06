import "../global.css";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Sora_600SemiBold } from "@expo-google-fonts/sora/600SemiBold";
import { Sora_700Bold } from "@expo-google-fonts/sora/700Bold";
import { useFonts } from "expo-font";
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
import * as Updates from "expo-updates";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import CallOverlay from "@/components/chat/CallOverlay";
import NativeUpdatePrompt from "@/components/settings/NativeUpdatePrompt";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { Toaster } from "@/components/ui/Toaster";
import { useChatCache } from "@/hooks/useChatCache";
import { setAndroidNavigationBar } from "@/lib/android-navigation-bar";
import { restorePreferences } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { callsSupported, listenForCalls } from "@/lib/call-client";
import AppLockGate from "@/components/AppLockGate";
import { startActivityLogging, useScreenLogging } from "@/lib/activity-log";
import { startAppLock } from "@/lib/app-lock";
import { initLogger, logError, logInfo } from "@/lib/logger";
import { palette, useTheme } from "@/lib/theme";
import { TRPCProvider } from "@/lib/trpc-client";
import { getUpdateLabel } from "@/lib/update-info";

void SplashScreen.preventAutoHideAsync();

void initLogger();
startActivityLogging();
startAppLock();

/** How long to wait for startup before showing the "taking too long" state. */
const STARTUP_TIMEOUT_MS = 10_000;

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

export default function RootLayout() {
	useScreenLogging();
	const [fontsLoaded, fontError] = useFonts({
		Inter_400Regular,
		Inter_500Medium,
		Inter_600SemiBold,
		Sora_600SemiBold,
		Sora_700Bold,
	});
	const [preferencesReady, setPreferencesReady] = useState(false);
	const [timedOut, setTimedOut] = useState(false);
	const reloading = useRef(false);
	const [checkSavedSession] = useState(() => {
		// Native requests use SecureStore cookies. A fresh install can show sign-in right away.
		if (Platform.OS === "web") return true;
		try {
			return !!authClient.getCookie();
		} catch {
			return true;
		}
	});
	const { data: session, isPending } = authClient.useSession();
	const userId = session?.user.id;
	const chatCacheReady = useChatCache(session?.user.id ?? "");
	const { dark, colors } = useTheme();
	const ready =
		(fontsLoaded || !!fontError) &&
		preferencesReady &&
		(!checkSavedSession || !isPending) &&
		chatCacheReady;

	useEffect(() => {
		void restorePreferences().finally(() => setPreferencesReady(true));
	}, []);
	useEffect(() => {
		if (!preferencesReady) return;
		void SystemUI.setBackgroundColorAsync(colors.background);
		void setAndroidNavigationBar(dark ? "dark" : "light");
	}, [colors.background, dark, preferencesReady]);
	useEffect(() => {
		if (fontError)
			logError("app", "App font failed to load", String(fontError));
	}, [fontError]);
	// Never hang on a black screen: if startup takes too long, show a retry state.
	useEffect(() => {
		if (ready || timedOut) return;
		const timer = setTimeout(() => {
			logError(
				"app",
				"Startup timed out",
				`App did not become ready within ${STARTUP_TIMEOUT_MS / 1000}s`,
			);
			setTimedOut(true);
		}, STARTUP_TIMEOUT_MS);
		return () => clearTimeout(timer);
	}, [ready, timedOut]);
	useEffect(() => {
		if (ready) {
			logInfo("app", "App ready — splash hidden");
			void SplashScreen.hideAsync();
		}
	}, [ready]);
	// Backstop: if the root view never lays out (so onLayout never fires),
	// the splash would stick forever. Hide it after 5s anyway so the
	// loading state is at least visible instead of a black screen.
	useEffect(() => {
		if (ready) return;
		const timer = setTimeout(() => {
			void SplashScreen.hideAsync();
		}, 5_000);
		return () => clearTimeout(timer);
	}, [ready]);
	useEffect(() => {
		if (ready && userId) return listenForCalls(userId);
	}, [ready, userId]);
	useEffect(() => {
		logInfo("auth", userId ? "Session active" : "No signed-in session");
	}, [userId]);

	const retryStartup = async () => {
		if (reloading.current) return;
		reloading.current = true;
		logInfo("app", "Retrying startup — reloading app");
		try {
			await Updates.reloadAsync();
		} catch (cause) {
			reloading.current = false;
			logError(
				"app",
				"Startup retry failed",
				cause instanceof Error ? cause.message : String(cause),
			);
			// Reload unavailable — keep waiting and restart the timeout.
			setTimedOut(false);
		}
	};

	return (
		<GestureHandlerRootView
			style={{ flex: 1, backgroundColor: colors.background }}
			onLayout={SplashScreen.hide}
		>
			<StatusBar style={dark ? "light" : "dark"} />
			{ready ? (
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
			) : timedOut ? (
				<View className="flex-1 items-center justify-center gap-3 px-8">
					<Text variant="title">Wave is taking too long to start</Text>
					<Text variant="body" tone="muted" className="text-center">
						Check your connection and try again.
					</Text>
					<Button label="Retry" onPress={() => void retryStartup()} />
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
