import { router } from "../trpc";
import { call } from "./call";
import { chat } from "./chat";
import { location } from "./location";
import { memory } from "./memory";
import { message } from "./message";
import { moment } from "./moment";
import { play } from "./play";
import { presence } from "./presence";
import { push } from "./push";
import { schedule } from "./schedule";
import { sticker } from "./sticker";
import { together } from "./together";
import { user } from "./user";

export const appRouter = router({
	user,
	voiceCall: call,
	location,
	push,
	chat,
	message,
	schedule,
	moment,
	sticker,
	presence,
	memory,
	play,
	together,
});

export type AppRouter = typeof appRouter;
