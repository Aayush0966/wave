import type { trpc } from "./trpc-client";

export const chatRoomCache = {
	staleTime: 30_000,
	gcTime: 60 * 60_000,
	refetchOnWindowFocus: false,
};

export async function prefetchChat(
	utils: ReturnType<typeof trpc.useUtils>,
	chatId: string,
	background = false,
) {
	const options = {
		...chatRoomCache,
		retry: false,
		trpc: { context: { background } },
	};
	await Promise.all([
		utils.chat.getChatById.prefetch({ chatId }, options),
		utils.message.getMessagesByChatId.prefetch({ chatId }, options),
	]);
}
