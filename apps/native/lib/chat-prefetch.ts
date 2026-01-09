import type { trpc } from "./trpc-client";

export const chatRoomCache = {
	staleTime: 30_000,
	gcTime: 60 * 60_000,
	refetchOnWindowFocus: false,
};

export async function prefetchChat(
	utils: ReturnType<typeof trpc.useUtils>,
	chatId: string,
) {
	await Promise.all([
		utils.chat.getChatById.prefetch(
			{ chatId },
			{ ...chatRoomCache, retry: false },
		),
		utils.message.getMessagesByChatId.prefetch(
			{ chatId },
			{ ...chatRoomCache, retry: false },
		),
	]);
}
