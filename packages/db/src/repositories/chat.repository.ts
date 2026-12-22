import type { PrismaClient } from "@prisma/client";
import type { CreateChatParams } from "../schemas/chat.schemas";
import { chatBackgroundMetadata } from "../schemas/chat-background";
import { mediaLabel } from "../schemas/media.schemas";
import CreteRepository from "./base.repository";

const CreateChatRepository = (db: PrismaClient) => {
	const getBlockStatus = async (chatId: string, userId: string) => {
		const peer = { chatParticipants: { some: { chatId } } };
		const blocks = await db.userBlock.findMany({
			where: {
				OR: [
					{ blockerId: userId, blocked: peer },
					{ blockedId: userId, blocker: peer },
				],
			},
			select: { blockerId: true },
		});
		return {
			isBlocked: blocks.length > 0,
			blockedByMe: blocks.some((block) => block.blockerId === userId),
		};
	};
	return {
		...CreteRepository(db.chat),
		getBlockStatus,
		getBlockedUsers: async (userId: string) =>
			(
				await db.userBlock.findMany({
					where: { blockerId: userId },
					orderBy: { createdAt: "desc" },
					select: {
						blocked: {
							select: { id: true, name: true, username: true, image: true },
						},
					},
				})
			).map((entry) => entry.blocked),
		getActivity: async (userId: string) => {
			const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
			const visible = {
				createdAt: { gte: since },
				chat: { chatParticipants: { some: { userId } } },
				deletedBy: {
					none: {
						OR: [
							{ deleteType: "EVERYONE" as const },
							{ deleteType: "SELF" as const, chatParticipant: { userId } },
						],
					},
				},
			};
			const [sent, received] = await Promise.all([
				db.message.count({ where: { ...visible, sender: { userId } } }),
				db.message.count({
					where: { ...visible, sender: { userId: { not: userId } } },
				}),
			]);
			return { sent, received };
		},
		/** The other person in each conversation. */
		getPeers: async (chatIds: string[], userId: string) =>
			(
				await db.chatParticipant.findMany({
					where: { chatId: { in: chatIds }, userId: { not: userId } },
					select: {
						chatId: true,
						userId: true,
						user: { select: { name: true, image: true } },
					},
				})
			).map((peer) => ({
				chatId: peer.chatId,
				userId: peer.userId,
				name: peer.user.name,
				image: peer.user.image,
			})),
		/** A conversation both people are in, if any. */
		getSharedChat: (userId: string, otherUserId: string) =>
			db.chat.findFirst({
				where: {
					AND: [
						{ chatParticipants: { some: { userId } } },
						{ chatParticipants: { some: { userId: otherUserId } } },
					],
				},
				select: {
					id: true,
					chatParticipants: { select: { id: true, userId: true } },
				},
				orderBy: { updatedAt: "desc" },
			}),
		getChatIdsForUser: async (userId: string) =>
			(
				await db.chatParticipant.findMany({
					where: { userId },
					select: { chatId: true },
				})
			).map((participant) => participant.chatId),
		getParticipantUserIds: async (chatId: string) =>
			(
				await db.chatParticipant.findMany({
					where: { chatId },
					select: { userId: true },
				})
			).map((participant) => participant.userId),
		removeForUser: async (chatId: string, userId: string) => {
			const [participant] = await db.$transaction(
				[
					db.chatParticipant.update({
						where: { userId_chatId: { userId, chatId } },
						data: { removedAt: new Date() },
					}),
					db.liveLocation.deleteMany({
						where: {
							chatId,
							OR: [{ ownerId: userId }, { recipientId: userId }],
						},
					}),
				],
				{ isolationLevel: "Serializable" },
			);
			return participant;
		},
		reopenForUser: (chatId: string, userId: string) =>
			db.chatParticipant.update({
				where: { userId_chatId: { userId, chatId } },
				data: { removedAt: null },
			}),
		setBlocked: async (
			userId: string,
			otherUserId: string,
			blocked: boolean,
		) => {
			if (blocked) {
				const [block] = await db.$transaction(
					[
						db.userBlock.upsert({
							where: {
								blockerId_blockedId: {
									blockerId: userId,
									blockedId: otherUserId,
								},
							},
							create: { blockerId: userId, blockedId: otherUserId },
							update: {},
						}),
						db.liveLocation.deleteMany({
							where: {
								OR: [
									{ ownerId: userId, recipientId: otherUserId },
									{ ownerId: otherUserId, recipientId: userId },
								],
							},
						}),
					],
					{ isolationLevel: "Serializable" },
				);
				return block;
			}
			return db.userBlock.deleteMany({
				where: { blockerId: userId, blockedId: otherUserId },
			});
		},
		getChatBetweenUsers: async ({ user1Id, user2Id }: CreateChatParams) => {
			const chats = await db.chat.findMany({
				where: {
					chatParticipants: {
						some: {
							userId: user1Id,
						},
					},
				},
				include: {
					chatParticipants: true,
				},
			});

			const chat = chats.find((c) => {
				const participantIds = c.chatParticipants.map((p) => p.userId);

				if (user1Id === user2Id) {
					return participantIds.length === 1 && participantIds[0] === user1Id;
				}

				return (
					participantIds.length === 2 &&
					participantIds.includes(user1Id) &&
					participantIds.includes(user2Id)
				);
			});

			return chat ?? null;
		},
		createChat: async ({ user1Id, user2Id }: CreateChatParams) => {
			const participantIds =
				user1Id === user2Id ? [user1Id] : [user1Id, user2Id];

			return db.chat.create({
				data: {
					title: "",
					chatParticipants: {
						create: participantIds.map((userId) => ({ userId })),
					},
				},
				include: {
					chatParticipants: true,
				},
			});
		},
		getUserChats: async (userId: string) => {
			const [chats, blocks, unreadCounts, nicknames] = await Promise.all([
				db.chat.findMany({
					where: {
						chatParticipants: {
							some: { userId: userId },
						},
					},
					include: {
						chatParticipants: {
							select: {
								id: true,
								userId: true,
								removedAt: true,
								user: {
									select: {
										image: true,
										name: true,
									},
								},
							},
						},
					},
				}),
				db.userBlock.findMany({
					where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
				}),
				db.message.groupBy({
					by: ["chatId"],
					_count: { _all: true },
					where: {
						chat: { chatParticipants: { some: { userId } } },
						sender: { userId: { not: userId } },
						deletedBy: {
							none: {
								OR: [
									{ deleteType: "EVERYONE" },
									{ deleteType: "SELF", chatParticipant: { userId } },
								],
							},
						},
						NOT: {
							seenBy: {
								some: {
									chatParticipant: { userId },
								},
							},
						},
					},
				}),
				db.nickname.findMany({
					where: { ownerId: userId },
					select: { targetId: true, nickname: true },
				}),
			]);
			const nicknameOf = new Map(
				nicknames.map((row) => [row.targetId, row.nickname]),
			);
			const unreadByChat = new Map(
				unreadCounts.map((row) => [row.chatId, row._count._all]),
			);
			const blockedByMe = new Set(
				blocks
					.filter((block) => block.blockerId === userId)
					.map((block) => block.blockedId),
			);
			const blockedMe = new Set(
				blocks
					.filter((block) => block.blockedId === userId)
					.map((block) => block.blockerId),
			);
			const chatListPromises = chats.map(async (chat) => {
				const otherParticipant = chat.chatParticipants.find(
					(p) => p.userId !== userId,
				);

				const lastMessage = await db.message.findFirst({
					where: {
						chatId: chat.id,
						deletedBy: {
							none: { deleteType: "SELF", chatParticipant: { userId } },
						},
					},
					select: {
						id: true,
						createdAt: true,
						senderId: true,
						content: true,
						messageType: true,
						deletedBy: {
							where: { deleteType: "EVERYONE" },
							select: { id: true },
						},
					},
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				});

				const ownParticipant = chat.chatParticipants.find(
					(participant) => participant.userId === userId,
				);
				if (
					ownParticipant?.removedAt &&
					(!lastMessage || lastMessage.createdAt <= ownParticipant.removedAt)
				)
					return null;
				return {
					id: chat.id,
					otherUserId: otherParticipant?.userId ?? null,
					blockedByMe:
						!!otherParticipant && blockedByMe.has(otherParticipant.userId),
					isBlocked:
						!!otherParticipant &&
						(blockedByMe.has(otherParticipant.userId) ||
							blockedMe.has(otherParticipant.userId)),
					participantId: ownParticipant?.id ?? "",
					title: chat.title,
					image: otherParticipant?.user.image || null,
					name:
						(otherParticipant && nicknameOf.get(otherParticipant.userId)) ||
						otherParticipant?.user.name ||
						null,
					realName: otherParticipant?.user.name || null,
					unseenMessageCount: unreadByChat.get(chat.id) ?? 0,
					time: lastMessage?.createdAt?.toISOString() || null,
					lastMessageSentBy: lastMessage?.senderId || "",
					lastMessageId: lastMessage?.id,
					lastMessageType: lastMessage?.deletedBy.length
						? undefined
						: lastMessage?.messageType,
					lastMessage: lastMessage?.deletedBy.length
						? "Message unsent"
						: lastMessage?.content || mediaLabel(lastMessage?.messageType),
				};
			});
			const chatList = (await Promise.all(chatListPromises)).filter(
				(item) => item !== null,
			);
			const photoIds = chatList.flatMap((chat) =>
				chat.lastMessageType === "IMAGE" &&
				chat.lastMessageId &&
				!chat.isBlocked
					? [chat.lastMessageId]
					: [],
			);
			// Only fetch attachment paths for visible last photos, in one batch.
			const photos = photoIds.length
				? await db.messageAttachment.findMany({
						where: { messageId: { in: photoIds } },
						select: { messageId: true, attachmentUrl: true },
					})
				: [];
			const byMessage = new Map(
				photos.map((photo) => [photo.messageId, photo.attachmentUrl]),
			);
			return chatList
				.map((item) => {
					const lastPhotoUrl = item.lastMessageId
						? byMessage.get(item.lastMessageId)
						: undefined;
					return lastPhotoUrl ? { ...item, lastPhotoUrl } : item;
				})
				.sort(
					(a, b) =>
						new Date(b.time ?? 0).getTime() - new Date(a.time ?? 0).getTime(),
				);
		},
		getChatById: async ({
			userId,
			chatId,
		}: {
			chatId: string;
			userId: string;
		}) => {
			const chat = await db.chat.findUniqueOrThrow({
				where: { id: chatId, chatParticipants: { some: { userId } } },
				include: {
					background: { select: chatBackgroundMetadata },
					chatParticipants: {
						include: {
							user: {
								select: {
									id: true,
									name: true,
									image: true,
								},
							},
						},
					},
					messages: {
						orderBy: { createdAt: "desc" },
						take: 1,
						include: {
							sender: {
								include: {
									user: {
										select: {
											name: true,
											id: true,
											image: true,
										},
									},
								},
							},
						},
					},
				},
			});
			const userIds = chat.chatParticipants.map((p) => p.userId);
			// Every nickname people in this chat gave each other, so both sides can see them.
			const nicknames = await db.nickname.findMany({
				where: { ownerId: { in: userIds }, targetId: { in: userIds } },
				select: { ownerId: true, targetId: true, nickname: true },
			});
			const participants = chat.chatParticipants.map((participant) => ({
				...participant,
				/** What you call them. */
				nickname:
					nicknames.find(
						(row) =>
							row.ownerId === userId && row.targetId === participant.userId,
					)?.nickname ?? null,
				/** What the others in this chat call them (for you: what they call you). */
				nicknameByOthers:
					nicknames.find(
						(row) =>
							row.ownerId !== userId && row.targetId === participant.userId,
					)?.nickname ?? null,
			}));
			const other = participants.find((p) => p.userId !== userId);
			return {
				...(await getBlockStatus(chatId, userId)),
				id: chat.id,
				title: chat.title,
				theme: chat.theme,
				background: chat.background,
				chatName: other?.nickname || other?.user.name || null,
				chatParticipants: participants,
				messages: chat.messages,
				lastMessage: chat.messages[0] || null,
				lastMessageTime: chat.messages[0]?.createdAt || null,
			};
		},
	};
};

export default CreateChatRepository;
