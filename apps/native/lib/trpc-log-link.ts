import type { TRPCLink } from "@trpc/client";
import type { AnyRouter } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { describeError, logError, logInfo, logWarn } from "./logger";

/** Fire constantly (presence, typing, location); logging every one would bury the rest. */
const quiet = new Set([
	"presence.heartbeat",
	"presence.activity",
	"location.publish",
	"location.deviceActive",
	"message.typing",
	"voiceCall.signal",
]);
const SLOW_MS = 4000;

/**
 * Logs every API failure and slow call, plus each action (mutation) you take, so the
 * in-app logs show what the app asked the server and what went wrong.
 */
export function logLink<TRouter extends AnyRouter>(): TRPCLink<TRouter> {
	return () =>
		({ op, next }) =>
			observable((observer) => {
				const started = Date.now();
				const name = `${op.type} ${op.path}`;
				const subscription = next(op).subscribe({
					next(value) {
						const ms = Date.now() - started;
						if (ms > SLOW_MS) logWarn("api", `Slow ${name}`, `${ms} ms`);
						else if (op.type === "mutation" && !quiet.has(op.path))
							logInfo("api", name, `${ms} ms`);
						observer.next(value);
					},
					error(error) {
						const ms = Date.now() - started;
						logError(
							"api",
							`${name} failed`,
							`${describeError(error)} · ${ms} ms`,
						);
						observer.error(error);
					},
					complete() {
						observer.complete();
					},
				});
				return () => subscription.unsubscribe();
			});
}
