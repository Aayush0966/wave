import { requireOptionalNativeModule } from "expo";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { useIsFocused } from "expo-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { describeError, logError } from "@/lib/logger";
import { type ThreadsLook, threadsHtml } from "@/lib/threads-html";

const DomWebView = lazy(async () => ({
	default: (await import("@expo/dom-webview")).DomWebView,
}));
const available = !!requireOptionalNativeModule("ExpoDomWebViewModule");

/**
 * The website's animated Threads background. It runs in a WebView, so it only mounts
 * while its screen is focused, and builds without the WebView keep the static art.
 */
export function ThreadsBackground(look: ThreadsLook) {
	const focused = useIsFocused();
	const html = threadsHtml(look);
	const [source, setSource] = useState<string>();
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (!available) return;
		let file: File | undefined;
		try {
			file = new File(Paths.cache, `wave-threads-${Crypto.randomUUID()}.html`);
			file.create();
			file.write(html);
			setSource(file.uri);
		} catch (error) {
			logError("app", "Animated background unavailable", describeError(error));
		}
		return () => {
			try {
				file?.delete();
			} catch {
				// The cache is reclaimed by the OS anyway.
			}
		};
	}, [html]);
	if (!source || !focused || failed) return null;
	return (
		<View
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{ position: "absolute", inset: 0 }}
		>
			<Animated.View
				entering={FadeIn.delay(250).duration(500)}
				style={{ flex: 1 }}
			>
				<Suspense fallback={null}>
					<DomWebView
						key={source}
						source={{ uri: source }}
						useExpoModulesBridge={false}
						scrollEnabled={false}
						style={{ flex: 1, backgroundColor: look.to }}
						onRenderProcessGone={() => setFailed(true)}
						onContentProcessDidTerminate={() => setFailed(true)}
					/>
				</Suspense>
			</Animated.View>
		</View>
	);
}
