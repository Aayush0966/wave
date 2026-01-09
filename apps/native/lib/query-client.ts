import NetInfo from "@react-native-community/netinfo";
import {
	focusManager,
	onlineManager,
	QueryCache,
	QueryClient,
} from "@tanstack/react-query";
import { AppState, Platform } from "react-native";
import { toast } from "./toast";

// Native apps have no window focus; foregrounding the app plays that role.
if (Platform.OS !== "web") {
	focusManager.setEventListener((setFocused) => {
		const subscription = AppState.addEventListener("change", (state) =>
			setFocused(state === "active"),
		);
		return () => subscription.remove();
	});
	onlineManager.setEventListener((setOnline) =>
		NetInfo.addEventListener((state) => setOnline(!!state.isConnected)),
	);
}

export function makeQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 30 * 1000,
			},
		},
		queryCache: new QueryCache({
			onError: (error, query) => {
				if (!query.getObserversCount() || query.meta?.showErrorToast === false)
					return;
				toast.error(error.message || "Something went wrong. Pull to retry.");
			},
		}),
	});
}

export const queryClient = makeQueryClient();
