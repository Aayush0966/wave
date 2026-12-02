import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@wave/db";
import type { BetterAuthPlugin } from "better-auth";
import {
	APIError,
	createAuthEndpoint,
	formCsrfMiddleware,
	sensitiveSessionMiddleware,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

const key = z.string().regex(/^[a-f0-9]{64}$/);
const device = z.object({ deviceKey: key });
const credential = device.extend({ secret: key });
const credentialLifetimeMs = 90 * 24 * 60 * 60 * 1000;

function deviceId(deviceKey: string) {
	return createHash("sha256").update(deviceKey).digest("hex");
}

// Binding the verifier to the current password hash invalidates it on password changes.
function credentialVerifier(secret: string, passwordHash: string) {
	return createHmac("sha256", passwordHash).update(secret).digest("hex");
}

function invalidCredential() {
	return new APIError("UNAUTHORIZED", {
		code: "INVALID_BIOMETRIC_CREDENTIAL",
		message: "Sign in with your password and set up biometric sign-in again.",
	});
}

export const biometric = {
	id: "wave-biometric",
	rateLimit: [
		{
			pathMatcher: (path) =>
				path === "/biometric/enroll" || path === "/sign-in/biometric",
			window: 60,
			max: 10,
		},
	],
	endpoints: {
		enrollBiometric: createAuthEndpoint(
			"/biometric/enroll",
			{
				method: "POST",
				body: credential.extend({
					userId: z.string().min(1),
					password: z.string().min(1).max(1024),
				}),
				use: [sensitiveSessionMiddleware],
			},
			async (ctx) => {
				const { user } = ctx.context.session;
				const { deviceKey, password, secret, userId } = ctx.body;
				if (user.id !== userId) throw new APIError("UNAUTHORIZED");

				const accounts = await ctx.context.internalAdapter.findAccounts(
					user.id,
				);
				const hash = accounts.find(
					(account) => account.providerId === "credential",
				)?.password;
				if (!hash || !(await ctx.context.password.verify({ hash, password }))) {
					throw new APIError("BAD_REQUEST", {
						code: "INVALID_PASSWORD",
						message: "Enter your current password.",
					});
				}

				const id = deviceId(deviceKey);
				const expiresAt = new Date(Date.now() + credentialLifetimeMs);
				const data = {
					userId,
					expiresAt,
					verifier: credentialVerifier(secret, hash),
				};
				await prisma.biometricCredential.upsert({
					where: { id },
					create: { id, ...data },
					update: data,
				});
				return ctx.json({ success: true });
			},
		),
		removeBiometric: createAuthEndpoint(
			"/biometric/remove",
			{ method: "POST", body: device, use: [sensitiveSessionMiddleware] },
			async (ctx) => {
				// The installation holds a separate random key for revoking its saved
				// credential, even if a different account is now using the phone.
				await prisma.biometricCredential.deleteMany({
					where: { id: deviceId(ctx.body.deviceKey) },
				});
				return ctx.json({ success: true });
			},
		),
		signInBiometric: createAuthEndpoint(
			"/sign-in/biometric",
			{ method: "POST", body: credential, use: [formCsrfMiddleware] },
			async (ctx) => {
				const entry = await prisma.biometricCredential.findUnique({
					where: { id: deviceId(ctx.body.deviceKey) },
				});
				if (!entry || entry.expiresAt <= new Date()) throw invalidCredential();

				const { internalAdapter, options } = ctx.context;
				const user = await internalAdapter.findUserById(entry.userId);
				if (
					!user ||
					(options.emailAndPassword?.requireEmailVerification &&
						!user.emailVerified)
				) {
					throw invalidCredential();
				}
				const accounts = await internalAdapter.findAccounts(user.id);
				const hash = accounts.find(
					(account) => account.providerId === "credential",
				)?.password;
				if (!hash) throw invalidCredential();
				const expectedVerifier = Buffer.from(entry.verifier, "hex");
				const actualVerifier = Buffer.from(
					credentialVerifier(ctx.body.secret, hash),
					"hex",
				);
				if (
					expectedVerifier.length !== actualVerifier.length ||
					!timingSafeEqual(expectedVerifier, actualVerifier)
				) {
					throw invalidCredential();
				}

				const session = await internalAdapter.createSession(user.id);
				if (!session) throw new APIError("INTERNAL_SERVER_ERROR");
				await setSessionCookie(ctx, { session, user });
				return ctx.json({ success: true });
			},
		),
	},
} satisfies BetterAuthPlugin;
