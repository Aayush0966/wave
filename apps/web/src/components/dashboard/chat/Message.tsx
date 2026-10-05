"use client";
import type { MessageStatus } from "@prisma/client";
import type { MessageFull } from "@wave/db";
import { gifCredit } from "@wave/db/schemas/catalog-gif";
import { parseLocationUri } from "@wave/db/schemas/location.schemas";
import { mediaLabel } from "@wave/db/schemas/media.schemas";
import { isEmojiMessage } from "@wave/db/schemas/message.schemas";
import { useChatStore } from "@wave/state";
import { Check, CheckCheck, Clock3, MapPin } from "lucide-react";
import { useRef } from "react";
import MessageActions from "./MessageActions";
import MessageReactions from "./MessageReactions";
import VoicePlayer from "./VoicePlayer";

type MessageProps = {
	message: MessageFull;
	currentUserId: string;
	/** Joined to the previous / next message from the same sender. */
	joinedTop?: boolean;
	joinedBottom?: boolean;
};

const Message = ({
	message,
	currentUserId,
	joinedTop = false,
	joinedBottom = false,
}: MessageProps) => {
	const replyHidden = useChatStore(
		(state) => !!state.hiddenMessageIds[message.replyToId ?? ""],
	);
	const isUnsent = message.deletedBy.some(
		(deleted) => deleted.deleteType === "EVERYONE",
	);
	const isPhoto =
		!isUnsent &&
		message.messageType === "IMAGE" &&
		message.MessageAttachment.length > 0;
	const emojiOnly =
		!isUnsent &&
		message.messageType === "TEXT" &&
		isEmojiMessage(message.content);
	const isSticker =
		!isUnsent &&
		message.messageType === "STICKER" &&
		message.MessageAttachment.length > 0;
	const unframed = isPhoto || emojiOnly || isSticker;
	const touch = useRef<{ x: number; y: number; id: number } | null>(null);
	const createdAt = new Date(message.createdAt);
	const isOwnMessage = message.senderId === currentUserId;
	const photoCaption = isPhoto && !!message.content?.trim();
	const bubbleColor = isOwnMessage
		? `hz-own rounded-br-md shadow-soft ${joinedTop ? "rounded-tr-md" : ""}`
		: `rounded-bl-md border border-line bg-their text-ink ${joinedTop ? "rounded-tl-md" : ""}`;
	const seen = message.seenBy.some(
		(receipt) => receipt.chatParticipantId !== message.senderId,
	);

	const STATUS_CONFIG: Record<
		MessageStatus,
		{
			label: string;
			icon: typeof Check;
			className: string;
		}
	> = {
		PENDING: { label: "Pending", icon: Clock3, className: "text-own-text/70" },
		SENT: { label: "Sent", icon: Check, className: "text-own-text/70" },
		DELIVERED: {
			label: "Delivered",
			icon: CheckCheck,
			className: "text-own-text/70",
		},
	};

	const status = STATUS_CONFIG[message.messageStatus];
	const StatusIcon = status.icon;
	return (
		<div
			className={`flex w-full ${!isOwnMessage ? "justify-start" : "justify-end"}`}
		>
			<div
				className={`flex max-w-[min(80%,32rem)] flex-col ${isOwnMessage ? "items-end" : "items-start"}`}
			>
				<div
					onTouchStart={(event) => {
						const finger = event.touches[0];
						touch.current =
							!isUnsent &&
							!message.id.startsWith("temp-") &&
							finger &&
							event.touches.length === 1 &&
							!(event.target as HTMLElement).closest("button,input,video,audio")
								? {
										x: finger.clientX,
										y: finger.clientY,
										id: finger.identifier,
									}
								: null;
					}}
					onTouchMove={(event) => {
						const finger = event.touches[0];
						if (
							touch.current &&
							(!finger || Math.abs(finger.clientY - touch.current.y) > 18)
						)
							touch.current = null;
					}}
					onTouchCancel={() => {
						touch.current = null;
					}}
					onTouchEnd={(event) => {
						const start = touch.current;
						touch.current = null;
						const finger = event.changedTouches[0];
						if (
							start &&
							finger?.identifier === start.id &&
							Math.abs(finger.clientY - start.y) <= 18 &&
							(isOwnMessage ? -1 : 1) * (finger.clientX - start.x) >= 56
						) {
							if (event.cancelable) event.preventDefault();
							useChatStore.getState().setReplyDraft(message.chatId, message);
						}
					}}
					className={
						unframed
							? "w-full text-ink"
							: `w-full rounded-[22px] px-4 py-2.5 ${bubbleColor}`
					}
				>
					{isUnsent ? (
						<p className="text-sm italic opacity-70">Message unsent</p>
					) : (
						<>
							{message.replyToId && (
								<blockquote className="mb-2 rounded-lg border-current border-l-2 bg-black/5 px-3 py-2 text-xs opacity-80">
									{(!replyHidden && message.replyTo?.content) ||
										(!replyHidden && message.replyTo
											? mediaLabel(message.replyTo.messageType) || "Attachment"
											: "Original message unavailable")}
								</blockquote>
							)}
							{message.MessageAttachment.map((attachment) => {
								if (message.messageType !== "LOCATION") return null;
								const pin = parseLocationUri(attachment.attachmentUrl);
								if (!pin)
									return (
										<p key={attachment.id} className="text-sm opacity-70">
											Location unavailable
										</p>
									);
								return (
									<a
										key={attachment.id}
										href={`https://www.openstreetmap.org/?mlat=${pin.latitude}&mlon=${pin.longitude}#map=17/${pin.latitude}/${pin.longitude}`}
										target="_blank"
										rel="noreferrer"
										className="flex min-w-52 items-center gap-3 rounded-lg bg-black/5 p-3 hover:bg-black/10"
									>
										<MapPin size={22} aria-hidden="true" />
										<span className="text-sm">
											<span className="block font-medium">
												{message.content || "Shared location"}
											</span>
											<span className="block text-xs opacity-70">
												{pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}
												{pin.accuracy != null
													? ` · ±${Math.round(pin.accuracy)} m`
													: ""}
											</span>
										</span>
									</a>
								);
							})}
							{message.MessageAttachment.map((attachment) =>
								message.messageType ===
								"LOCATION" ? null : message.messageType === "AUDIO" ? (
									<VoicePlayer
										key={attachment.id}
										src={attachment.attachmentUrl}
										waveform={attachment.waveform}
										durationMs={attachment.durationMs}
									/>
								) : isSticker ? (
									<img
										key={attachment.id}
										src={attachment.attachmentUrl}
										alt="Sticker"
										loading="lazy"
										width={148}
										height={148}
										className="h-[148px] w-[148px] object-contain drop-shadow-sm"
									/>
								) : message.messageType === "VIDEO" ? (
									<video
										key={attachment.id}
										src={attachment.attachmentUrl}
										controls
										preload="none"
										className="max-h-96 w-full rounded-lg"
									>
										<track kind="captions" />
									</video>
								) : (
									<a
										key={attachment.id}
										href={attachment.attachmentUrl}
										target="_blank"
										rel="noreferrer"
										className={`flex ${isOwnMessage ? "justify-end" : "justify-start"}`}
									>
										<img
											src={attachment.attachmentUrl}
											alt={message.content || "Shared image"}
											loading="lazy"
											className="block h-auto max-h-[min(22rem,48dvh)] w-auto max-w-full rounded-2xl object-contain"
										/>
									</a>
								),
							)}
							{message.MessageAttachment.map((attachment) => {
								const source = gifCredit(attachment.attachmentUrl);
								return (
									source && (
										<a
											key={attachment.id}
											href={source.url}
											target="_blank"
											rel="noreferrer"
											className="mt-1 block text-gray-500 text-xs hover:underline dark:text-gray-400"
										>
											{source.label}
										</a>
									)
								);
							})}
							{!isPhoto &&
								message.content &&
								message.messageType !== "LOCATION" && (
									<p
										className={`wrap-break-word whitespace-pre-wrap ${emojiOnly ? "text-4xl leading-relaxed" : "text-[15px] leading-relaxed"}`}
									>
										{message.content}
									</p>
								)}
						</>
					)}
					<div
						className={
							isPhoto
								? `flex flex-col ${isOwnMessage ? "items-end" : "items-start"}`
								: undefined
						}
					>
						<div
							className={
								photoCaption
									? `mt-1 max-w-full rounded-[22px] px-4 py-2 ${bubbleColor}`
									: undefined
							}
						>
							{photoCaption && (
								<p className="wrap-break-word whitespace-pre-wrap text-sm leading-relaxed">
									{message.content}
								</p>
							)}
							<div
								className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${joinedBottom && !message.editedAt && message.messageStatus !== "PENDING" ? "hidden" : ""} ${isOwnMessage && (!unframed || photoCaption) ? "text-own-text/70" : "text-gray-500 dark:text-gray-400"}`}
							>
								{message.editedAt && (
									<span
										title={`Edited ${new Date(message.editedAt).toLocaleString()}`}
									>
										edited ·{" "}
									</span>
								)}
								<time dateTime={createdAt.toISOString()}>
									{createdAt.toLocaleTimeString([], {
										hour: "numeric",
										minute: "2-digit",
									})}
								</time>
								{isOwnMessage && !seen && (
									<span title={status.label}>
										<StatusIcon
											className={unframed ? "text-current" : status.className}
											size={14}
											strokeWidth={2.5}
											aria-hidden="true"
										/>
									</span>
								)}
							</div>
						</div>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-1">
					{!isUnsent && (
						<MessageReactions message={message} currentUserId={currentUserId} />
					)}
					<MessageActions message={message} own={isOwnMessage} />
				</div>
			</div>
		</div>
	);
};
export default Message;
