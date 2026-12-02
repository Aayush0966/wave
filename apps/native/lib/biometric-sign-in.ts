import { isRunningInExpoGo } from "expo";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import z from "zod";
import { authClient } from "./auth-client";

const accountKey = "wave.biometric.account";
const secretKey = "wave.biometric.secret";
const deviceOnly = {
	keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const protectedStorage = {
	...deviceOnly,
	keychainService: "wave.biometric",
	requireAuthentication: true,
};

const savedAccountSchema = z.object({
	deviceKey: z.string().regex(/^[a-f0-9]{64}$/),
	email: z.email(),
});

export type BiometricAccount = z.infer<typeof savedAccountSchema>;

type AuthErrorPayload = {
	code?: string;
	message?: string;
	statusText?: string;
};

function postBiometric(
	path: "/biometric/enroll" | "/biometric/remove" | "/sign-in/biometric",
	body: Record<string, string>,
) {
	return authClient.$fetch<unknown, AuthErrorPayload>(path, {
		method: "POST",
		body,
	});
}

export const supportsBiometricSignIn =
	Platform.OS === "android" || (Platform.OS === "ios" && !isRunningInExpoGo());

export function canUseBiometrics() {
	return supportsBiometricSignIn && SecureStore.canUseBiometricAuthentication();
}

export async function getBiometricAccount() {
	if (!supportsBiometricSignIn) return null;
	const value = await SecureStore.getItemAsync(accountKey, deviceOnly);
	if (!value) return null;
	try {
		return savedAccountSchema.safeParse(JSON.parse(value)).data ?? null;
	} catch {
		return null;
	}
}

async function clearBiometricAccount() {
	await Promise.allSettled([
		SecureStore.deleteItemAsync(accountKey, deviceOnly),
		SecureStore.deleteItemAsync(secretKey, protectedStorage),
	]);
}

function wasCancelled(error: unknown) {
	return error instanceof Error && /cancel(?:l)?ed/i.test(error.message);
}

async function generateKey() {
	const bytes = await Crypto.getRandomBytesAsync(32);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
}

export async function enrollBiometrics(
	user: { id: string; email: string },
	password: string,
) {
	if (!canUseBiometrics() || (await getBiometricAccount())) {
		throw new Error("Biometric setup unavailable");
	}

	const [secret, deviceKey] = await Promise.all([generateKey(), generateKey()]);
	const account = { deviceKey, email: user.email };
	const options = {
		...protectedStorage,
		authenticationPrompt: "Confirm biometric sign-in for Wave",
	};
	let enrolled = false;
	try {
		// Android prompts when saving. A new iOS entry prompts on the first read.
		await SecureStore.setItemAsync(secretKey, secret, options);
		if (
			Platform.OS === "ios" &&
			(await SecureStore.getItemAsync(secretKey, options)) !== secret
		) {
			throw new Error("Could not verify the saved biometric credential");
		}
		const { error } = await postBiometric("/biometric/enroll", {
			userId: user.id,
			deviceKey,
			secret,
			password,
		});
		if (error?.code === "INVALID_PASSWORD")
			return { status: "invalid-password" } as const;
		if (error) throw new Error("Could not enable biometric sign-in");

		try {
			await SecureStore.setItemAsync(
				accountKey,
				JSON.stringify(account),
				deviceOnly,
			);
		} catch (error) {
			await removeBiometrics(account).catch(() => {});
			throw error;
		}

		enrolled = true;
		return { status: "enabled", account } as const;
	} catch (error) {
		if (wasCancelled(error)) return { status: "cancelled" } as const;
		throw error;
	} finally {
		if (!enrolled) await clearBiometricAccount();
	}
}

export async function removeBiometrics({ deviceKey }: BiometricAccount) {
	const { error } = await postBiometric("/biometric/remove", { deviceKey });
	if (error) throw new Error("Could not remove biometric sign-in");
	await clearBiometricAccount();
}

export async function signInWithBiometrics({ deviceKey }: BiometricAccount) {
	if (!canUseBiometrics()) return "unavailable";

	let secret: string | null;
	try {
		secret = await SecureStore.getItemAsync(secretKey, {
			...protectedStorage,
			authenticationPrompt: "Sign in to Wave",
		});
	} catch (error) {
		if (wasCancelled(error)) return "cancelled";
		return "unavailable";
	}

	if (!secret) {
		await clearBiometricAccount();
		return "invalid";
	}

	let response: Awaited<ReturnType<typeof postBiometric>>;
	try {
		response = await postBiometric("/sign-in/biometric", { deviceKey, secret });
	} catch (error) {
		if (__DEV__) {
			console.warn("[biometric-sign-in] Network request failed:", error);
		}
		return "unreachable";
	}
	const { error } = response;
	if (error?.code === "INVALID_BIOMETRIC_CREDENTIAL") {
		await clearBiometricAccount();
		return "invalid";
	}
	if (error) {
		if (__DEV__) {
			console.warn("[biometric-sign-in] Server returned error:", error);
		}
		throw new Error(
			error.message || error.statusText || "Could not sign in with biometrics",
		);
	}

	return "signed-in";
}
