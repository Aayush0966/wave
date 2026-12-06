import NetInfo from "@react-native-community/netinfo";
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { logInfo, logWarn } from "./logger";

let started = false;

/** Records when Wave moves to the foreground/background and when the network changes. */
export function startActivityLogging() {
	if (started || Platform.OS === "web") return;
	started = true;
	let appState = AppState.currentState;
	AppState.addEventListener("change", (next) => {
		if (next === appState) return;
		logInfo("app", `App ${appState} → ${next}`);
		appState = next;
	});
	AppState.addEventListener("memoryWarning", () =>
		logWarn("app", "Low memory warning from the OS"),
	);
	let network = "";
	NetInfo.addEventListener((state) => {
		const summary = state.isConnected
			? `${state.type}${state.isInternetReachable === false ? " (no internet)" : ""}`
			: "offline";
		if (summary === network) return;
		network = summary;
		(state.isConnected ? logInfo : logWarn)("network", `Network: ${summary}`);
	});
}

/** One line per screen you open, so a log reads like what you did. */
export function useScreenLogging() {
	const pathname = usePathname();
	useEffect(() => {
		if (pathname) logInfo("nav", `Opened ${pathname}`);
	}, [pathname]);
}
