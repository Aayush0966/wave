import { Suspense } from "react";
import ChatShell from "@/components/dashboard/chat/ChatShell";
import SearchUser from "@/components/dashboard/SearchUser";
import {
	ChatListSkeleton,
	PageSkeleton,
} from "@/components/dashboard/Skeletons";
import ChatSidebar from "./ChatSidebar";

export default function ChatLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<Suspense fallback={<PageSkeleton />}>
			<ChatShell
				sidebar={
					<>
						<div className="flex items-center justify-between px-5 pt-5 pb-3">
							<h1 className="font-display text-4xl">Messages</h1>
							<SearchUser />
						</div>
						<Suspense fallback={<ChatListSkeleton />}>
							<ChatSidebar />
						</Suspense>
					</>
				}
			>
				{children}
			</ChatShell>
		</Suspense>
	);
}
