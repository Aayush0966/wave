import { create } from "@wave/state";
import { requireOptionalNativeModule } from "expo-modules-core";
import { AppState, Platform } from "react-native";
import { describeError, logInfo, logWarn } from "./logger";
import { storage } from "./storage";

const KEY = "wave.app-lock";
/** Quick trips out (photo picker, permission dialogs, a glance at another app) don't relock. */
const GRACE_MS = 30_000;

type AppLock = {
	/** null until the saved setting has loaded. */
	enabled: boolean | null;
	locked: boolean;
	authenticating: boolean;
};

export const useAppLock = create<AppLock>()(() => ({
	enabled: null,
	locked: true,
	authenticating: false,
}));

export type LockMethod = { available: boolean; label: string };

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
		return { available: false, label: "App lock" };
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
	const LocalAuthentication = await getLocalAuthentication();
	if (!LocalAuthentication) {
		logWarn("lock", "App lock is not available on this build");
		return false;
	}
	if (useAppLock.getState().authenticating) return false;
	useAppLock.setState({ authenticating: true });
	try {
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage: reason,
			// Android face unlock is usually "weak" biometrics; allow it, with PIN fallback.
			biometricsSecurityLevel: "weak",
			disableDeviceFallback: false,
			cancelLabel: "Cancel",
		});
		if (result.success) logInfo("lock", "Unlocked");
		else logWarn("lock", "Unlock failed", result.error);
		return result.success;
	} catch (error) {
		logWarn("lock", "Unlock error", describeError(error));
		return false;
	} finally {
		useAppLock.setState({ authenticating: false });
	}
}

export async function unlock() {
	if (await authenticate()) useAppLock.setState({ locked: false });
}

export async function setAppLockEnabled(enabled: boolean) {
	// Prove it's you (and that the lock works on this phone) before turning it on or off.
	if (!(await authenticate(enabled ? "Turn on app lock" : "Turn off app lock")))
		return false;
	useAppLock.setState({ enabled, locked: false });
	await storage.set(KEY, enabled ? "on" : "off");
	logInfo("lock", enabled ? "App lock turned on" : "App lock turned off");
	return true;
}

let started = false;

/** Loads the setting and relocks when Wave returns after being away for a while. */
export function startAppLock() {
	if (started || Platform.OS === "web") {
		useAppLock.setState({ enabled: false, locked: false });
		return;
	}
	started = true;
	void storage.get(KEY).then((value) => {
		const enabled = value === "on";
		useAppLock.setState({ enabled, locked: enabled });
	});
	let leftAt: number | null = null;
	AppState.addEventListener("change", (state) => {
		const { enabled, authenticating } = useAppLock.getState();
		// The system unlock prompt itself backgrounds the app on Android.
		if (!enabled || authenticating) return;
		if (state === "background") leftAt = Date.now();
		else if (state === "active" && leftAt !== null) {
			if (Date.now() - leftAt > GRACE_MS) useAppLock.setState({ locked: true });
			leftAt = null;
		}
	});
}
