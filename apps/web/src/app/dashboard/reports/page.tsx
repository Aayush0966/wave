import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { BoatArt } from "@/components/brand/Illustrations";
import PageContent from "@/components/dashboard/PageContent";
import PersonAvatar from "@/components/dashboard/PersonAvatar";
import { trpc } from "@/lib/trpc-server";

export default async function ActivityPage() {
	const server = await trpc();
	const [activity, chats] = await Promise.all([
		server.chat.getActivity(),
		server.chat.getUserChats(),
	]);
	return (
		<PageContent
			title="Activity"
			description="Your messaging over the last 7 days."
		>
			<dl className="grid grid-cols-2 gap-3">
				<div className="rounded-[28px] border border-line bg-card p-6 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-float">
					<dt className="text-muted-ink text-xs">Messages sent</dt>
					<dd className="mt-2 font-display text-6xl text-gold-ink tabular-nums">
						{activity.sent.toLocaleString()}
					</dd>
				</div>
				<div className="rounded-[28px] border border-line bg-card p-6 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-float">
					<dt className="text-muted-ink text-xs">Messages received</dt>
					<dd className="mt-2 font-display text-6xl text-gold-ink tabular-nums">
						{activity.received.toLocaleString()}
					</dd>
				</div>
			</dl>
			<section className="mt-8">
				<h2 className="mb-3 font-display text-3xl">Recent conversations</h2>
				{chats.length ? (
					<ul className="hz-stagger space-y-2">
						{chats.slice(0, 5).map((chat) => (
							<li key={chat.id}>
								<Link
									href={`/dashboard/chat/${chat.id}`}
									className="flex items-center gap-3 rounded-3xl border border-line bg-card p-3 outline-none transition-all duration-300 hover:-translate-y-0.5 hover:shadow-soft focus-visible:ring-2 focus-visible:ring-gold-bright"
								>
									<PersonAvatar name={chat.name || "You"} image={chat.image} />
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium text-sm">
											{chat.title || chat.name || "You"}
										</span>
										<span className="mt-1 block truncate text-muted-ink text-xs">
											{chat.lastMessage || "No messages yet"}
										</span>
									</span>
									<ArrowUpRight size={16} className="text-gray-400" />
								</Link>
							</li>
						))}
					</ul>
				) : (
					<div className="rounded-[28px] border border-line bg-card px-5 py-10 text-center">
						<BoatArt />
						<p className="text-gray-500 text-sm dark:text-text-secondary">
							Your conversations will appear here.
						</p>
						<Link
							href="/dashboard/chat"
							className="mt-3 inline-block text-gold-ink text-sm hover:underline"
						>
							Open messages
						</Link>
					</div>
				)}
			</section>
		</PageContent>
	);
}
