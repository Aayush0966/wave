import type { ChatTheme, ChatWallpaper } from "@wave/state";
import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect } from "react";
import { ThemeScope } from "@/components/ui/ThemeScope";
import { setAndroidNavigationBar } from "@/lib/android-navigation-bar";
import { useConversationTheme } from "@/lib/chat-appearance";
import { useTheme } from "@/lib/theme";

export function ConversationThemeScope({
	theme,
	wallpaper,
	children,
}: {
	theme: ChatTheme;
	wallpaper?: ChatWallpaper;
	children: ReactNode;
}) {
	const appearance = useConversationTheme(theme);
	const focused = useIsFocused();
	const appDark = useTheme().dark;
	useEffect(() => {
		if (!focused) return;
		void setAndroidNavigationBar(appearance.dark ? "dark" : "light").catch(
			() => {},
		);
		return () => {
			void setAndroidNavigationBar(appDark ? "dark" : "light").catch(() => {});
		};
	}, [appearance.dark, appDark, focused]);
	return (
		<ThemeScope {...appearance} landscape={appearance.landscape && !wallpaper}>
			{focused && <StatusBar style={appearance.dark ? "light" : "dark"} />}
			{children}
		</ThemeScope>
	);
}
