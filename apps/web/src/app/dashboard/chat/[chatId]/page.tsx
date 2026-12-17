import { TRPCError } from "@trpc/server";
import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import ChatHeaderActions from "@/components/dashboard/chat/ChatHeaderActions";
import ChatPresence from "@/components/dashboard/chat/ChatPresence";
import ChatSearch from "@/components/dashboard/chat/ChatSearch";
import PersonAvatar from "@/components/dashboard/PersonAvatar";
import { ConversationSkeleton } from "@/components/dashboard/Skeletons";
import { getServerSession, trpc } from "@/lib/trpc-server";
import MessageComposer from "../../../../components/dashboard/chat/MessageComposer";
import MessageList from "../../../../components/dashboard/chat/MessageList";
import { sendMessage } from "./actions";

const ChatPage = async ({
	params,
}: {
	params: Promise<{ chatId: string }>;
}) => {
	const chatId = (await params)?.chatId;
	const session = await getServerSession();
	if (!session) {
		redirect("/auth/signin");
	}
	const serverTrpc = await trpc();
	const [chat, result] = await Promise.all([
		serverTrpc.chat.getChatById({ chatId }),
		serverTrpc.message.getMessagesByChatId({ chatId }),
	]).catch((error: unknown) => {
		if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
		throw error;
	});
	if (!chat) {
		redirect("/dashboard");
	}
	const otherParticipant = chat.chatParticipants.find(
		(participant) => participant.user.id !== session.user.id,
	);
	const sender = chat.chatParticipants.find(
		(participant) => participant.user.id === session.user.id,
	);
	if (!sender) {
		redirect("/dashboard");
	}
	const sendMessageForChat = sendMessage.bind(null, chatId, sender.id);

	return (
		<div className="flex min-w-0 flex-1 flex-col bg-surface">
			{/* header */}
			<div className="flex h-20 w-full shrink-0 items-center justify-between border-line border-b px-4 sm:px-8">
				<div className="flex min-w-0 items-center gap-3">
					<Link
						href="/dashboard/chat"
						aria-label="Back to chats"
						className="rounded-full p-2 md:hidden"
					>
						<ArrowLeft size={20} />
					</Link>
					{otherParticipant?.user.image ? (
						<Image
							src={otherParticipant.user.image}
							alt="User Avatar"
							width={42}
							height={42}
							className="size-[42px] animate-pop rounded-full object-cover ring-2 ring-gold-bright/50"
						/>
					) : (
						<PersonAvatar
							name={otherParticipant?.user.name ?? "?"}
							className="size-[42px] animate-pop"
						/>
					)}
					<div className="min-w-0">
						<span className="block truncate font-display text-2xl leading-tight sm:text-3xl">
							{otherParticipant?.user.name ?? session.user.name}
						</span>
						<ChatPresence chatId={chatId} senderId={sender.id} />
					</div>
				</div>
				<div className="flex shrink-0 items-center gap-1 sm:gap-3">
					<ChatSearch
						key={`search:${chatId}`}
						chatId={chatId}
						currentParticipantId={sender.id}
						participantNames={Object.fromEntries(
							chat.chatParticipants.map((participant) => [
								participant.id,
								participant.user.name,
							]),
						)}
					/>
					<ChatHeaderActions
						userId={session.user.id}
						fallback={{
							id: chat.id,
							participantId: sender.id,
							otherUserId: otherParticipant?.user.id ?? null,
							isBlocked: chat.isBlocked,
							blockedByMe: chat.blockedByMe,
							title: chat.title ?? "",
							image: otherParticipant?.user.image ?? null,
							name: otherParticipant?.user.name ?? session.user.name,
						}}
					/>
				</div>
			</div>

			{/* messages */}
			<MessageList
				key={`messages:${chatId}`}
				initialMessages={result.messages}
				senderId={sender.id}
				chatId={chatId}
				initialHasMore={result.hasMore}
				cursor={result.nextCursor}
				participantNames={Object.fromEntries(
					chat.chatParticipants.map((participant) => [
						participant.id,
						participant.user.name,
					]),
				)}
				participantPhotos={Object.fromEntries(
					chat.chatParticipants.map((participant) => [
						participant.id,
						participant.user.image,
					]),
				)}
			/>

			{/* message composer */}
			<MessageComposer
				initialBlocked={chat.isBlocked}
				key={`composer:${chatId}`}
				action={sendMessageForChat}
				chatId={chatId}
				senderId={sender.id}
			/>
		</div>
	);
};
export default function Page(props: { params: Promise<{ chatId: string }> }) {
	return (
		<Suspense fallback={<ConversationSkeleton />}>
			<ChatPage {...props} />
		</Suspense>
	);
}
