import { router } from "../trpc";
import { call } from "./call";
import { chat } from "./chat";
import { location } from "./location";
import { message } from "./message";
import { push } from "./push";
import { user } from "./user";

export const appRouter = router({
	user,
	voiceCall: call,
	location,
	push,
	chat,
	message,
});

export type AppRouter = typeof appRouter;
