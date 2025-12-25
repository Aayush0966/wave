import { redirect } from "next/navigation";
import { getServerSession, trpc } from "@/lib/trpc-server";
import ChatSidebarList from "./ChatSidebarList";

const ChatSidebar = async () => {
	const session = await getServerSession();

	if (!session) {
		redirect("/auth/signin");
	}

	const serverTrpc = await trpc();
	const chats = await serverTrpc.chat.getUserChats();
	return (
		<ChatSidebarList
			userId={session.user.id}
			initialChats={chats}
			name={session.user.name}
		/>
	);
};

export default ChatSidebar;
