import { prisma } from "@wave/db";
import { sendExpoPush } from "./message-notifications";

/** A device is only nudged about an update once per day at most. */
export const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export type NudgeOutcome = {
	nudged: string[];
	skipped: { token: string; reason: string }[];
	failed: { token: string; error: string }[];
};

/**
 * Sends an "update available" push to every registered device that is
 * behind the latest published build — or to one device when onlyToken is
 * given. A device is only nudged once per day; devices that never reported
 * a build (versionCode null) are not nudged, because they may already be
 * current. Each device gets its own push so a failure on one never blocks
 * the others, and lastNudgedAt is only stamped when Expo accepted the push.
 */
export async function sendUpdateNudges(options?: {
	onlyToken?: string;
}): Promise<NudgeOutcome> {
	const outcome: NudgeOutcome = { nudged: [], skipped: [], failed: [] };
	const manifest = await prisma.updateManifest.findUnique({
		where: { id: "latest" },
	});
	if (!manifest) {
		outcome.failed.push({
			token: options?.onlyToken ?? "",
			error: "No update manifest published yet.",
		});
		return outcome;
	}
	const devices = await prisma.pushDevice.findMany({
		where: {
			...(options?.onlyToken ? { token: options.onlyToken } : {}),
			versionCode: { lt: manifest.versionCode },
		},
		include: { session: { select: { userId: true } } },
	});
	if (options?.onlyToken && devices.length === 0) {
		outcome.skipped.push({
			token: options.onlyToken,
			reason: "Device is up to date, unknown, or no longer registered.",
		});
		return outcome;
	}
	const cooldownSince = new Date(Date.now() - NUDGE_COOLDOWN_MS);
	for (const device of devices) {
		if (device.lastNudgedAt && device.lastNudgedAt > cooldownSince) {
			outcome.skipped.push({ token: device.token, reason: "Nudged recently." });
			continue;
		}
		const result = await sendExpoPush(
			[
				{
					token: device.token,
					userId: device.session.userId,
					title: "Wave update available",
					body: "Open Settings, then App updates, to get the latest Wave.",
					data: { type: "update-available", userId: device.session.userId },
					// A week is enough: the update stays available, and a stale
					// nudge about a build that is itself superseded is noise.
					ttl: 7 * 24 * 60 * 60,
				},
			],
			`update-nudge:${device.token.slice(-8)}`,
		);
		if (!result.ok) {
			outcome.failed.push({
				token: device.token,
				error: result.error ?? "Expo push failed.",
			});
			continue;
		}
		// Stamp only when Expo accepted it. The token may have been deleted
		// by sendExpoPush (DeviceNotRegistered); then there is nothing to stamp.
		await prisma.pushDevice.updateMany({
			where: { token: device.token },
			data: { lastNudgedAt: new Date() },
		});
		outcome.nudged.push(device.token);
	}
	return outcome;
}
