import { create } from "@wave/state";
import { requireOptionalNativeModule } from "expo-modules-core";
import { AppState, Platform } from "react-native";
import { describeError, logInfo, logWarn } from "./logger";
import { storage } from "./storage";

const KEY = "wave.app-lock";

type AppLock = {
	/** null until the saved setting has loaded. */
	enabled: boolean | null;
	locked: boolean;
	authenticating: boolean;
	foreground: boolean;
	error: string | null;
};

export const useAppLock = create<AppLock>()(() => ({
	enabled: null,
	locked: true,
	authenticating: false,
	foreground:
		AppState.currentState !== "background" &&
		AppState.currentState !== "inactive",
	error: null,
}));

export type LockMethod = {
	available: boolean;
	label: string;
	needsBuild?: boolean;
};

/**
 * expo-local-authentication is a native module, so an over-the-air update can
 * ship this file but cannot add the native part to an installed app. On a
 * build that predates the module the static import throws at load time and
 * blanks the whole app (versionCode 16, Dec 6 2026), and a failed dynamic
 * import is still reported as a fatal error even when the rejection is
 * caught, so check for the native module first and never import the package
 * at all when it is absent. The lock simply stays off until the app is
 * rebuilt with the native module.
 */
type LocalAuthenticationModule = typeof import("expo-local-authentication");
let localAuthPromise: Promise<LocalAuthenticationModule | null> | null = null;
function getLocalAuthentication(): Promise<LocalAuthenticationModule | null> {
	if (!localAuthPromise) {
		if (!requireOptionalNativeModule("ExpoLocalAuthentication")) {
			localAuthPromise = Promise.resolve(null);
		} else {
			localAuthPromise = import("expo-local-authentication").catch(() => null);
		}
	}
	return localAuthPromise;
}

/** "Face unlock", "Fingerprint", etc. for this phone, or why it can't be used. */
export async function lockMethod(): Promise<LockMethod> {
	if (Platform.OS === "web")
		return { available: false, label: "Not on the web" };
	const LocalAuthentication = await getLocalAuthentication();
	if (!LocalAuthentication)
		return { available: false, label: "App lock", needsBuild: true };
	const [hardware, enrolled, types] = await Promise.all([
		LocalAuthentication.hasHardwareAsync(),
		LocalAuthentication.isEnrolledAsync(),
		LocalAuthentication.supportedAuthenticationTypesAsync(),
	]);
	const face = types.includes(
		LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
	);
	const label =
		Platform.OS === "ios" && face
			? "Face ID"
			: face
				? "Face unlock"
				: types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
					? Platform.OS === "ios"
						? "Touch ID"
						: "Fingerprint"
					: "Screen lock";
	// Without biometrics the phone's PIN/pattern still works as the lock.
	const level = await LocalAuthentication.getEnrolledLevelAsync();
	return {
		available:
			(hardware && enrolled) ||
			level !== LocalAuthentication.SecurityLevel.NONE,
		label,
	};
}

export async function authenticate(reason = "Unlock Wave") {
	if (useAppLock.getState().authenticating) return false;
	useAppLock.setState({ authenticating: true, error: null });
	try {
		const LocalAuthentication = await getLocalAuthentication();
		if (!LocalAuthentication) {
			useAppLock.setState({
				error: "Install the latest Wave build to use app lock on this device.",
			});
			return false;
		}
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage: reason,
			biometricsSecurityLevel: "weak",
			disableDeviceFallback: false,
			cancelLabel: "Cancel",
		});
		if (result.success) {
			logInfo("lock", "Device authentication succeeded");
		} else {
			logWarn("lock", "Device authentication failed", result.error);
			useAppLock.setState({
				error:
					result.error === "not_enrolled" ||
					result.error === "not_available" ||
					result.error === "passcode_not_set"
						? "Set up a screen lock in your device settings, then try again."
						: "Couldn’t verify it was you. Try unlocking again.",
			});
		}
		return result.success;
	} catch (error) {
		logWarn("lock", "Unlock error", describeError(error));
		useAppLock.setState({
			error: "Couldn’t open your device’s unlock prompt. Try again.",
		});
		return false;
	} finally {
		useAppLock.setState({ authenticating: false });
	}
}

let unlockOnResume = false;

export async function unlock() {
	if (!(await authenticate())) return;
	if (useAppLock.getState().foreground) useAppLock.setState({ locked: false });
	else unlockOnResume = true;
}

export async function setAppLockEnabled(enabled: boolean) {
	// Prove it's you (and that the lock works on this phone) before turning it on or off.
	if (!(await authenticate(enabled ? "Turn on app lock" : "Turn off app lock")))
		return false;
	if (!(await storage.set(KEY, enabled ? "on" : "off"))) {
		useAppLock.setState({
			error: "Couldn’t save the app lock setting. Try again.",
		});
		return false;
	}
	useAppLock.setState({ enabled, locked: false });
	logInfo("lock", enabled ? "App lock turned on" : "App lock turned off");
	return true;
}

let started = false;

/** Loads the setting and locks as soon as the app enters the background. */
export function startAppLock() {
	if (started) return;
	started = true;
	if (Platform.OS === "web") {
		useAppLock.setState({ enabled: false, locked: false });
		return;
	}
	void storage.get(KEY).then((value) => {
		const enabled = value === "on";
		useAppLock.setState({ enabled, locked: enabled });
	});
	AppState.addEventListener("change", (state) => {
		const { enabled, authenticating } = useAppLock.getState();
		// Android may launch an OS credential activity during authentication.
		if (state === "active" && unlockOnResume) {
			unlockOnResume = false;
			useAppLock.setState({ foreground: true, locked: false });
			return;
		}
		useAppLock.setState({
			foreground: state === "active",
			...(state === "background" &&
				enabled &&
				!authenticating && { locked: true, error: null }),
		});
	});
}
