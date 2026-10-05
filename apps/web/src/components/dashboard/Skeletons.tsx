import WaveMark from "@/components/brand/WaveMark";

const bar = "animate-shimmer rounded-full bg-raised";

export function ChatListSkeleton() {
	return (
		<div role="status" aria-label="Loading chats" className="space-y-2 p-4">
			{[0, 1, 2, 3, 4, 5].map((i) => (
				<div key={i} className="flex items-center gap-3 py-2.5">
					<span className="size-12 shrink-0 animate-shimmer rounded-full bg-raised" />
					<span className="flex-1 space-y-2">
						<span className={`block h-3 w-2/5 ${bar}`} />
						<span
							className={`block h-2.5 w-4/5 ${bar}`}
							style={{ animationDelay: `${i * 90}ms` }}
						/>
					</span>
				</div>
			))}
		</div>
	);
}

export function ConversationSkeleton() {
	return (
		<div
			role="status"
			aria-label="Loading conversation"
			className="flex min-w-0 flex-1 flex-col"
		>
			<div className="flex h-20 items-center gap-3 border-line border-b px-6">
				<span className="size-10 animate-shimmer rounded-full bg-raised" />
				<span className={`h-3.5 w-36 ${bar}`} />
			</div>
			<div className="flex flex-1 flex-col justify-end gap-4 p-6">
				{["w-56", "w-72", "ml-auto w-64", "w-48", "ml-auto w-40"].map(
					(size, i) => (
						<span
							key={size}
							className={`h-12 animate-shimmer rounded-3xl bg-raised ${size}`}
							style={{ animationDelay: `${i * 130}ms` }}
						/>
					),
				)}
			</div>
			<span className="m-4 h-14 animate-shimmer rounded-full bg-raised" />
		</div>
	);
}

export function PageSkeleton() {
	return (
		<div
			role="status"
			aria-label="Loading"
			className="flex flex-1 items-center justify-center"
		>
			<WaveMark className="w-24 animate-shimmer text-gold-bright" />
		</div>
	);
}
