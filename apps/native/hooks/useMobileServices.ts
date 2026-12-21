import NetInfo from "@react-native-community/netinfo";
import { TRPCClientError } from "@trpc/client";
import {
	knockChannel,
	knockPattern,
	knockPatterns,
} from "@wave/db/schemas/chat-play";
import { create } from "@wave/state";
import { isRunningInExpoGo } from "expo";
import * as Application from "expo-application";
import Constants from "expo-constants";
import type {
	DevicePushToken,
	NotificationPermissionsStatus,
	NotificationResponse,
} from "expo-notifications";
import { useEffect, useRef } from "react";
import { AppState, Platform, Vibration } from "react-native";
import { activeChat } from "@/lib/active-chat";
import { apiClient } from "@/lib/api-client";
import { usePreferencesStore } from "@/lib/appearance";
import { flushPendingLocation, refreshLiveLocation } from "@/lib/live-location";
import { describeError, logError, logInfo, logWarn } from "@/lib/logger";
import { openChat, openSettings } from "@/lib/navigation";
import { refreshWidget } from "@/lib/photo-widget";
import { pusherClient } from "@/lib/pusher-client";

type PushStatus =
	| "checking"
	| "registered"
	| "permission-required"
	| "channel-disabled"
	| "native-build-required"
	| "server-update-required"
	| "firebase-config-required"
	| "unavailable";

export const usePushStatus = create<{
	status: PushStatus;
	canAskAgain: boolean;
}>()(() => ({
	status: "checking",
	canAskAgain: true,
}));

let retryRegistration: (() => void) | undefined;

export function retryPushRegistration() {
	retryRegistration?.();
}

/** "Turn on" from the banner: ask if Android still lets us, otherwise open Wave's settings. */
export async function enableNotifications() {
	const notifications = await import("expo-notifications");
	const current = await notifications.getPermissionsAsync();
	if (!current.granted && current.canAskAgain) {
		const result = await notifications.requestPermissionsAsync();
		if (result.granted) {
			retryPushRegistration();
			return;
		}
	}
	const { Linking } = await import("react-native");
	await Linking.openSettings();
}

// Serialize writes so an old mute list cannot replace newer settings on the server.
let registration = Promise.resolve();

export function useMobileServices(userId: string, mutedChatIds: string | null) {
	useEffect(() => {
		if (!userId || Platform.OS !== "android") return;
		const sync = () => void refreshWidget(userId).catch(() => {});
		sync();
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") sync();
		});
		return () => subscription.remove();
	}, [userId]);
	const expoToken = useRef<string | null>(null);
	useEffect(() => {
		if (!userId || Platform.OS === "web" || isRunningInExpoGo()) return;
		let connected = false;
		let interval: ReturnType<typeof setInterval> | undefined;
		const refresh = () => {
			if (AppState.currentState !== "active") return;
			void refreshLiveLocation(userId).catch((error: unknown) =>
				logWarn(
					"location",
					"Foreground location refresh failed",
					describeError(error),
				),
			);
		};
		const schedule = () => {
			clearInterval(interval);
			if (AppState.currentState !== "active") return;
			refresh();
			interval = setInterval(refresh, 45_000);
		};
		const network = NetInfo.addEventListener((state) => {
			if (state.isConnected && !connected) {
				// Back online (Wi-Fi or data): push the fix we couldn't send, even with Wave
				// in the background, then take a fresh one if Wave is open.
				void flushPendingLocation().catch(() => {});
				refresh();
			}
			connected = !!state.isConnected;
		});
		const foreground = AppState.addEventListener("change", schedule);
		schedule();
		return () => {
			clearInterval(interval);
			network();
			foreground.remove();
		};
	}, [userId]);

	useEffect(() => {
		if (!userId || mutedChatIds === null || Platform.OS === "web") return;
		if (isRunningInExpoGo()) {
			usePushStatus.setState({ status: "native-build-required" });
			return;
		}
		const muted = JSON.parse(mutedChatIds) as string[];
		let cancelled = false;
		let retryThisEffect: () => void;
		let starting = false;
		let cleanup: (() => void) | undefined;
		const setStatus = (status: PushStatus) => {
			if (!cancelled) usePushStatus.setState({ status });
		};
		const setup = async () => {
			if (usePushStatus.getState().status !== "registered")
				setStatus("checking");
			const notifications = await import("expo-notifications");
			if (cancelled) return;
			notifications.setNotificationHandler({
				handleNotification: async ({ request }) => {
					const {
						chatId,
						userId: recipientId,
						type,
					} = request.content.data ?? {};
					// The realtime subscription shows the in-app banner when it's connected.
					// Update nudges have no chat: they always show, so the user
					// sees there is a new build waiting.
					const show =
						recipientId === userId &&
						(type === "update-available" ||
							(typeof chatId === "string" &&
								(type === "knock"
									? !muted.includes(chatId)
									: AppState.currentState !== "active" ||
										(!activeChat.isReading(chatId) &&
											!muted.includes(chatId) &&
											usePreferencesStore.getState().bannersEnabled &&
											!pusherClient.channel(`presence-chat-${chatId}`)
												?.subscribed))));
					return {
						shouldShowBanner: show,
						shouldShowList: show,
						shouldPlaySound: show,
						// Lets the server's unread total land on the app icon too.
						shouldSetBadge: type !== "knock",
					};
				},
			});
			const open = (response: NotificationResponse | null) => {
				if (!response) return;
				const data = response.notification.request.content.data;
				logInfo(
					"push",
					"Notification tapped",
					typeof data?.type === "string" ? data.type : "message",
				);
				notifications.clearLastNotificationResponse();
				if (data?.type === "update-available" && data.userId === userId) {
					openSettings();
					return;
				}
				if (data?.userId === userId && typeof data.chatId === "string")
					openChat(data.chatId);
			};
			const taps = notifications.addNotificationResponseReceivedListener(open);
			const received = notifications.addNotificationReceivedListener(
				(notification) => {
					const data = notification.request.content.data;
					// Android channels vibrate on their own in the background, but not
					// reliably while the app is open — and iOS has no channel buzz at
					// all. So buzz here whenever a knock lands and the app is active;
					// the channel still handles it when the app is in the background.
					const pattern = knockPattern.safeParse(data?.pattern).data;
					// TEMP-DIAG (Dec 2026): knock tracing. Remove once delivery is proven.
					logInfo(
						"push",
						"Notification received",
						`${AppState.currentState}, ${
							typeof data?.type === "string" ? data.type : "message"
						} · pattern=${pattern ?? "none"} · muted=${
							typeof data?.chatId === "string" && muted.includes(data.chatId)
						}`,
					);
					if (
						data?.type === "knock" &&
						data.userId === userId &&
						pattern &&
						(Platform.OS === "ios" || AppState.currentState === "active")
					)
						Vibration.vibrate(knockPatterns[pattern].timings);
				},
			);
			open(notifications.getLastNotificationResponse());
			const canNotify = (permission: NotificationPermissionsStatus) =>
				permission.granted ||
				permission.ios?.status ===
					notifications.IosAuthorizationStatus.PROVISIONAL ||
				permission.ios?.status ===
					notifications.IosAuthorizationStatus.EPHEMERAL;
			const register = async (devicePushToken?: DevicePushToken) => {
				const knockModes =
					Platform.OS === "android"
						? (
								await Promise.all(
									knockPattern.options.map(async (pattern) => {
										const settings = knockPatterns[pattern];
										// Android freezes a channel's settings at creation: calling
										// setNotificationChannelAsync again never fixes a channel
										// that was created without vibration (or had it turned off).
										// Delete it first so it is rebuilt with the vibration pattern.
										await notifications
											.deleteNotificationChannelAsync(knockChannel(pattern))
											.catch(() => {});
										const channel =
											await notifications.setNotificationChannelAsync(
												knockChannel(pattern),
												{
													name: `Secret Knock · ${settings.name}`,
													importance: notifications.AndroidImportance.HIGH,
													sound: null,
													enableVibrate: true,
													vibrationPattern: settings.timings,
													lockscreenVisibility:
														notifications.AndroidNotificationVisibility.PRIVATE,
													showBadge: false,
												},
											);
										return channel &&
											channel.importance !==
												notifications.AndroidImportance.NONE
											? [pattern]
											: [];
									}),
								)
							).flat()
						: knockPattern.options;
				const channel =
					Platform.OS === "android"
						? await notifications.setNotificationChannelAsync("messages", {
								name: "Messages",
								importance: notifications.AndroidImportance.HIGH,
								sound: "default",
								enableVibrate: true,
								vibrationPattern: [0, 250, 250, 250],
								lockscreenVisibility:
									notifications.AndroidNotificationVisibility.PUBLIC,
								showBadge: true,
							})
						: null;
				const permission = await notifications.getPermissionsAsync();
				if (cancelled) return;
				if (!canNotify(permission)) {
					logWarn(
						"push",
						"Notifications are off for Wave — nothing will arrive outside the app",
						`${permission.status}, can ask again: ${permission.canAskAgain}`,
					);
					usePushStatus.setState({ canAskAgain: permission.canAskAgain });
					return setStatus("permission-required");
				}
				const messagesDisabled =
					channel?.importance === notifications.AndroidImportance.NONE;
				const projectId =
					Constants.easConfig?.projectId ??
					Constants.expoConfig?.extra?.eas?.projectId;
				const token =
					!devicePushToken && expoToken.current
						? expoToken.current
						: (
								await notifications.getExpoPushTokenAsync({
									projectId,
									devicePushToken,
								})
							).data;
				if (cancelled) return;
				expoToken.current = token;
				// Report the running build with the registration, so the
				// dashboard's device table knows which build this phone is on.
				const buildVersion = Application.nativeBuildVersion ?? null;
				const versionCode =
					buildVersion && /^\d+$/.test(buildVersion)
						? Number(buildVersion)
						: undefined;
				const write = registration.then(async () => {
					if (!cancelled)
						await apiClient.push.register.mutate({
							token,
							mutedChatIds: muted,
							knocksEnabled: knockModes.length > 0,
							knockModes,
							...(Constants.expoConfig?.version
								? { appVersion: Constants.expoConfig.version }
								: {}),
							...(versionCode ? { versionCode } : {}),
						});
				});
				registration = write.catch(() => {});
				await write;
				// TEMP-DIAG (Dec 2026): knock tracing. Remove once delivery is proven.
				logInfo(
					"push",
					"Push token registered",
					`muted=${muted.length} · knocks=${knockModes.join(",") || "none"}`,
				);
				setStatus(messagesDisabled ? "channel-disabled" : "registered");
			};
			let pending = false;
			let attempts = 0;
			let nextDeviceToken: DevicePushToken | undefined;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const retry = async () => {
				if (pending || cancelled) return;
				clearTimeout(timer);
				if (usePushStatus.getState().status !== "registered")
					setStatus("checking");
				pending = true;
				const deviceToken = nextDeviceToken;
				nextDeviceToken = undefined;
				if (deviceToken) expoToken.current = null;
				try {
					await register(deviceToken);
					attempts = 0;
				} catch (error) {
					if (cancelled) return;
					logError(
						"push",
						"Push registration failed",
						error instanceof Error ? error.message : String(error),
					);
					if (
						error instanceof TRPCClientError &&
						error.data?.code === "NOT_FOUND"
					) {
						setStatus("server-update-required");
					} else if (
						Platform.OS === "android" &&
						error instanceof Error &&
						/FirebaseApp|Firebase options/i.test(error.message)
					) {
						setStatus("firebase-config-required");
					} else {
						setStatus("unavailable");
						if (attempts < 3)
							timer = setTimeout(() => void retry(), 2000 * 2 ** attempts++);
					}
				} finally {
					pending = false;
					if (nextDeviceToken && !cancelled) void retry();
				}
			};
			const tokens = notifications.addPushTokenListener((devicePushToken) => {
				expoToken.current = null;
				nextDeviceToken = devicePushToken;
				void retry();
			});
			const resume = () => {
				attempts = 0;
				void retry();
			};
			retryThisEffect = resume;
			retryRegistration = resume;
			let online = false;
			const network = NetInfo.addEventListener((state) => {
				if (state.isConnected && !online) resume();
				online = !!state.isConnected;
			});
			const foreground = AppState.addEventListener("change", (state) => {
				if (state === "active") resume();
			});
			cleanup = () => {
				clearTimeout(timer);
				taps.remove();
				received.remove();
				tokens.remove();
				network();
				foreground.remove();
			};
			void retry();
		};
		const start = () => {
			if (starting || cancelled) return;
			starting = true;
			void setup()
				.catch((error: unknown) => {
					logError(
						"push",
						"Push services could not start",
						error instanceof Error ? error.message : String(error),
					);
					setStatus("unavailable");
				})
				.finally(() => {
					starting = false;
				});
		};
		retryThisEffect = start;
		retryRegistration = start;
		start();
		return () => {
			cancelled = true;
			if (retryRegistration === retryThisEffect) retryRegistration = undefined;
			cleanup?.();
		};
	}, [userId, mutedChatIds]);
}
