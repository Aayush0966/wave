import { expo } from "@better-auth/expo";
import { prisma } from "@wave/db";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { username } from "better-auth/plugins";
import { biometric } from "./biometric";
import sendEmail from "./emails/sendEmail";

export const auth = betterAuth<BetterAuthOptions>({
	database: prismaAdapter(prisma, {
		provider: "postgresql",
	}),
	trustedOrigins: [
		process.env.CORS_ORIGIN || "",
		"mybettertapp://",
		"exp://",
		"exps://",
	],
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: false,
	},
	emailVerification: {
		sendVerificationEmail: async ({ user, url }) => {
			await sendEmail({
				to: user.email,
				name: user.name,
				link: url,
				subject: "Verify your email address",
				type: "EMAIL_VERIFY",
			});
		},
	},
	advanced: {
		defaultCookieAttributes: {
			sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
			secure: process.env.NODE_ENV === "production",
			httpOnly: true,
		},
	},
	plugins: [expo(), username(), biometric],
});
