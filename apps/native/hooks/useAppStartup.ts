import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Sora_600SemiBold } from "@expo-google-fonts/sora/600SemiBold";
import { Sora_700Bold } from "@expo-google-fonts/sora/700Bold";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useChatCache } from "@/hooks/useChatCache";
import { restorePreferences } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { describeError, logError } from "@/lib/logger";

const waitForSession = () => {
	if (Platform.OS === "web") return true;
	try {
		return Boolean(authClient.getCookie());
	} catch (error) {
		logError("auth", "Couldn’t read the saved session", describeError(error));
		return true;
	}
};

export function useAppStartup() {
	const [fontsLoaded, fontError] = useFonts({
		Inter_400Regular,
		Inter_500Medium,
		Inter_600SemiBold,
		Sora_600SemiBold,
		Sora_700Bold,
	});
	const [preferencesReady, setPreferencesReady] = useState(false);
	const [wait, setWait] = useState(waitForSession);
	const [timedOut, setTimedOut] = useState(false);
	const [useDefaults, setUseDefaults] = useState(false);
	const { data: session, error, isPending, refetch } = authClient.useSession();
	const cacheReady = useChatCache(session?.user.id ?? "");
	const waitingForSession = !session && wait && (isPending || Boolean(error));
	const ready =
		!waitingForSession &&
		(useDefaults ||
			((fontsLoaded || !!fontError) && preferencesReady && cacheReady));

	useEffect(() => {
		void restorePreferences()
			.catch((cause: unknown) =>
				logError(
					"app",
					"Preferences could not be restored",
					describeError(cause),
				),
			)
			.finally(() => setPreferencesReady(true));
	}, []);
	useEffect(() => {
		if (session || (!isPending && !error)) setWait(false);
	}, [session, isPending, error]);
	useEffect(() => {
		if (fontError)
			logError("app", "App font failed to load", describeError(fontError));
	}, [fontError]);
	useEffect(() => {
		if (ready || timedOut) return;
		const timer = setTimeout(() => {
			logError("app", "Startup timed out");
			setTimedOut(true);
		}, 10_000);
		return () => clearTimeout(timer);
	}, [ready, timedOut]);
	useEffect(() => {
		const timer = setTimeout(hideSplash, ready ? 0 : 5000);
		return () => clearTimeout(timer);
	}, [ready]);
	const retry = () => {
		setTimedOut(false);
		if (!waitingForSession) {
			setUseDefaults(true);
			return;
		}
		void Promise.resolve()
			.then(() => refetch())
			.catch((cause: unknown) => {
				logError("auth", "Session retry failed", describeError(cause));
				setTimedOut(true);
			});
	};
	return {
		session,
		preferencesReady,
		status: ready ? "ready" : timedOut ? "delayed" : "loading",
		waitingForSession,
		retry,
		openSignIn: () => {
			setWait(false);
			setUseDefaults(true);
		},
	};
}

export function hideSplash() {
	void SplashScreen.hideAsync().catch((error: unknown) =>
		logError("app", "Couldn’t hide splash screen", describeError(error)),
	);
}
