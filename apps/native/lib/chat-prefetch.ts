import type { trpc } from "./trpc-client";

export const chatMessageCache = {
	staleTime: 30_000,
	gcTime: 10 * 60_000,
	refetchOnWindowFocus: false,
};

export async function prefetchChat(
	utils: ReturnType<typeof trpc.useUtils>,
	chatId: string,
) {
	await Promise.all([
		utils.chat.getChatById.prefetch({ chatId }, { retry: false }),
		utils.message.getMessagesByChatId.prefetch(
			{ chatId },
			{ ...chatMessageCache, retry: false },
		),
	]);
}
