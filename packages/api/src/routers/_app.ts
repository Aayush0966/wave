import { router } from "../trpc";
import { chat } from "./chat";
import { location } from "./location";
import { message } from "./message";
import { push } from "./push";
import { user } from "./user";

export const appRouter = router({
	user,
	location,
	push,
	chat,
	message,
});

export type AppRouter = typeof appRouter;
