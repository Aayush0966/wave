import { create } from "@wave/state";
import { env } from "./env";
import { logWarn } from "./logger";
import { storage } from "./storage";

type Drafts = Record<string, string>;
export const useChatDrafts = create<{
	userId: string;
	drafts: Drafts;
	ready: boolean;
}>()(() => ({
	userId: "",
	drafts: {},
	ready: false,
}));
const keyFor = (userId: string) => `wave:drafts:v1:${env.serverUrl}:${userId}`;
let writes = Promise.resolve();
let active: { userId: string; drafts: Drafts } | undefined;

export function loadChatDrafts(userId: string) {
	const scope = { userId, drafts: {} as Drafts };
	active = scope;
	useChatDrafts.setState({ userId, drafts: {}, ready: false });
	if (!userId) return;
	writes = writes.then(async () => {
		const value = await storage.get(keyFor(userId));
		let drafts: Drafts = {};
		if (value) {
			try {
				drafts = Object.fromEntries(
					Object.entries(JSON.parse(value)).filter(
						(entry): entry is [string, string] => typeof entry[1] === "string",
					),
				);
			} catch {
				logWarn("chat", "Saved drafts could not be read");
			}
		}
		scope.drafts = { ...drafts, ...scope.drafts };
		if (active === scope)
			useChatDrafts.setState({ drafts: scope.drafts, ready: true });
	});
}

export function setChatDraft(userId: string, chatId: string, value: string) {
	const scope = active;
	if (!scope || scope.userId !== userId) return;
	scope.drafts = { ...scope.drafts, [chatId]: value };
	useChatDrafts.setState({ drafts: scope.drafts });
	writes = writes.then(async () => {
		if (
			!(await storage.set(
				keyFor(userId),
				JSON.stringify(
					Object.fromEntries(
						Object.entries(scope.drafts).filter(([, text]) => text.trim()),
					),
				),
			))
		)
			logWarn("chat", "Couldn’t save conversation drafts");
	});
}
