"use client";

import { useChatStore } from "@wave/state";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { trpc } from "@/lib/trpc-client";

export type DetailsView = "activity" | "shared";

const control =
	"min-h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm dark:border-gray-700 dark:bg-background-secondary";
const button =
	"rounded-lg px-3 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40";
const dateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "medium",
});

function LocalTime({ at }: { at: string | Date }) {
	const date = new Date(at);
	return (
		<time dateTime={date.toISOString()}>{dateFormatter.format(date)}</time>
	);
}

function Activity({ peerId }: { peerId: string }) {
	const activity = trpc.presence.get.useQuery(
		{ userId: peerId },
		{
			refetchInterval: 15_000,
			staleTime: 0,
			meta: { suppressErrorToast: true },
		},
	);
	const info = activity.data;
	if (activity.isError)
		return (
			<p role="alert">
				Activity is unavailable.{" "}
				<button
					type="button"
					className={button}
					onClick={() => void activity.refetch()}
				>
					Retry
				</button>
			</p>
		);
	if (!info) return <p role="status">Loading activity…</p>;
	if (info.hidden)
		return (
			<p className="text-gray-500 dark:text-text-secondary">
				{info.reason === "yours"
					? "Turn on your last seen visibility to see their activity."
					: "This person has hidden their activity."}
			</p>
		);

	const times = [
		["Online since", info.state === "offline" ? null : info.onlineSince],
		["Last opened Wave", info.lastOpenedAt],
		["Last went to background", info.lastBackgroundAt],
		["Last seen", info.lastSeenAt],
	] as const;
	const status =
		info.state === "active"
			? "Using Wave"
			: info.state === "background"
				? "Wave in background"
				: "Offline";
	return (
		<dl className="divide-y divide-gray-200 rounded-xl border border-gray-200 text-sm dark:divide-gray-700 dark:border-gray-700">
			<div className="flex items-center justify-between gap-4 px-4 py-3">
				<dt>Current status</dt>
				<dd className="font-medium">{status}</dd>
			</div>
			{times.map(([label, at]) => (
				<div
					key={label}
					className="flex items-center justify-between gap-4 px-4 py-3"
				>
					<dt>{label}</dt>
					<dd className="text-right text-gray-500 dark:text-text-secondary">
						{at ? <LocalTime at={at} /> : "—"}
					</dd>
				</div>
			))}
		</dl>
	);
}

const mediaKinds = [
	["media", "Photos and videos"],
	["photos", "Photos"],
	["videos", "Videos"],
	["links", "Links"],
] as const;

function mediaLinks(content: string | null) {
	return [...new Set(content?.match(/https?:\/\/[^\s<>"']+/gi) ?? [])].flatMap(
		(match) => {
			try {
				return [new URL(match.replace(/[.,!?;]+$/, ""))];
			} catch {
				return [];
			}
		},
	);
}

function dateBoundary(value: string, inclusiveEnd = false) {
	if (!value) return undefined;
	const day = new Date(`${value}T00:00:00`);
	if (Number.isNaN(day.getTime())) return undefined;
	if (inclusiveEnd) day.setDate(day.getDate() + 1);
	return day.toISOString();
}

function SharedMedia({
	chatId,
	userId,
	peerId,
	name,
	close,
}: {
	chatId: string;
	userId: string;
	peerId: string | null;
	name: string;
	close: () => void;
}) {
	const [kind, setKind] = useState<(typeof mediaKinds)[number][0]>("media");
	const [personId, setPersonId] = useState("");
	const [from, setFrom] = useState("");
	const [through, setThrough] = useState("");
	const validDates = !from || !through || from <= through;
	const result = trpc.message.browse.useInfiniteQuery(
		{
			view: "shared",
			chatId,
			kind,
			personId: personId || undefined,
			from: dateBoundary(from),
			before: dateBoundary(through, true),
		},
		{
			enabled: validDates,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			meta: { suppressErrorToast: true },
		},
	);
	const messages = result.data?.pages.flatMap((page) => page.messages) ?? [];
	return (
		<>
			<div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
				<label className="grid gap-1">
					Show
					<select
						className={control}
						value={kind}
						onChange={(event) => {
							const selected = mediaKinds.find(
								([value]) => value === event.target.value,
							);
							if (selected) setKind(selected[0]);
						}}
					>
						{mediaKinds.map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>
				<label className="grid gap-1">
					Sent by
					<select
						className={control}
						value={personId}
						onChange={(event) => setPersonId(event.target.value)}
					>
						<option value="">Everyone</option>
						<option value={userId}>You</option>
						{peerId && <option value={peerId}>{name}</option>}
					</select>
				</label>
				<label className="grid gap-1">
					From
					<input
						type="date"
						className={control}
						value={from}
						onChange={(event) => setFrom(event.target.value)}
					/>
				</label>
				<label className="grid gap-1">
					Through
					<input
						type="date"
						className={control}
						value={through}
						onChange={(event) => setThrough(event.target.value)}
					/>
				</label>
			</div>
			{!validDates ? (
				<p role="alert">Choose an end date on or after the start date.</p>
			) : result.isPending ? (
				<p role="status">Loading shared items…</p>
			) : result.isError && !messages.length ? (
				<p role="alert">
					Couldn’t load shared items.{" "}
					<button
						type="button"
						className={button}
						onClick={() => void result.refetch()}
					>
						Retry
					</button>
				</p>
			) : !messages.length ? (
				<p role="status" className="text-gray-500 dark:text-text-secondary">
					No shared items match these filters.
				</p>
			) : (
				<>
					<ul
						className={
							kind === "links" ? "space-y-3" : "grid gap-3 sm:grid-cols-2"
						}
					>
						{messages.map((message) => {
							const sender =
								message.sender.user.id === userId
									? "You"
									: message.sender.user.name;
							return (
								<li
									key={message.id}
									className="min-w-0 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700"
								>
									{kind === "links" ? (
										<div className="grid gap-2 px-3 pt-3">
											{mediaLinks(message.content).map((url) => (
												<a
													key={url.href}
													href={url.href}
													target="_blank"
													rel="noreferrer"
													className="truncate text-emerald-700 text-sm hover:underline dark:text-emerald-400"
												>
													{url.href}
												</a>
											))}
										</div>
									) : (
										message.MessageAttachment.map(({ id, attachmentUrl }) =>
											message.messageType === "VIDEO" ? (
												<video
													key={id}
													aria-label={`Video from ${sender}`}
													src={attachmentUrl}
													controls
													preload="metadata"
													className="aspect-video w-full bg-black object-contain"
												>
													<track kind="captions" />
												</video>
											) : (
												<a
													key={id}
													href={attachmentUrl}
													target="_blank"
													rel="noreferrer"
												>
													<img
														src={attachmentUrl}
														loading="lazy"
														alt={message.content || `Photo from ${sender}`}
														className="aspect-video w-full bg-gray-100 object-contain dark:bg-gray-800"
													/>
												</a>
											),
										)
									)}
									<div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
										<span className="font-medium">{sender}</span>
										<span className="text-gray-500 dark:text-text-secondary">
											<LocalTime at={message.createdAt} />
										</span>
										<button
											type="button"
											className={button}
											onClick={() => {
												close();
												useChatStore
													.getState()
													.focusMessage(chatId, message.id);
											}}
										>
											Show in chat
										</button>
									</div>
								</li>
							);
						})}
					</ul>
					{result.hasNextPage && (
						<button
							type="button"
							className={`${button} mt-3`}
							disabled={result.isFetchingNextPage}
							onClick={() => void result.fetchNextPage()}
						>
							{result.isFetchingNextPage
								? "Loading…"
								: result.isFetchNextPageError
									? "Retry loading more"
									: "Load more"}
						</button>
					)}
				</>
			)}
		</>
	);
}

export default function ChatSettingsDetails({
	view,
	chatId,
	userId,
	peerId,
	name,
	close,
	restoreFocus,
}: {
	view: DetailsView | null;
	chatId: string;
	userId: string;
	peerId: string | null;
	name: string;
	close: () => void;
	restoreFocus: () => void;
}) {
	const title =
		view === "activity" ? "Online activity" : "Shared media and links";
	return (
		<Dialog.Root
			open={view !== null}
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
				<Dialog.Content
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						restoreFocus();
					}}
					aria-describedby={undefined}
					className="fixed top-1/2 left-1/2 z-50 max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 text-night-800 shadow-xl outline-none sm:p-6 dark:border-gray-700 dark:bg-background-secondary dark:text-text-primary"
				>
					<div className="mb-4 flex items-center justify-between gap-3">
						<Dialog.Title className="font-semibold text-lg">
							{title}
						</Dialog.Title>
						<Dialog.Close
							aria-label="Close"
							className="rounded-full p-2 hover:bg-gray-100 dark:hover:bg-gray-800"
						>
							<X size={18} />
						</Dialog.Close>
					</div>
					{view === "activity" && peerId && <Activity peerId={peerId} />}
					{view === "shared" && (
						<SharedMedia
							chatId={chatId}
							userId={userId}
							peerId={peerId}
							name={name}
							close={close}
						/>
					)}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
