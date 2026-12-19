import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import sharp from "sharp";
import type { Context } from "../src/context";

// Opt in with a disposable Postgres database after applying migrations.
test("sealed rounds and widget consent are enforced for both users", {
	skip: !process.env.WAVE_TEST_DATABASE_URL,
}, async (t) => {
	process.env.DATABASE_URL = process.env.WAVE_TEST_DATABASE_URL;
	// Disable push dispatch outside a Next request.
	t.mock.method(
		createRequire(import.meta.url)("next/server"),
		"after",
		() => {},
	);
	const { prisma, createMessageRepository, CreateChatRepository } =
		await import("@wave/db");
	const { together } = await import("../src/routers/together");
	const users = [randomUUID(), randomUUID(), randomUUID()];
	const chatId = randomUUID();
	const input = { chatId };
	const [a, b, other] = users.map((id) =>
		together.createCaller({
			session: { user: { id } },
			repos: {
				message: createMessageRepository(prisma),
				chat: CreateChatRepository(prisma),
			},
		} as Context),
	);
	try {
		await prisma.user.createMany({
			data: users.map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
				emailVerified: true,
				username: id,
				displayUsername: id,
				createdAt: new Date(),
				updatedAt: new Date(),
			})),
		});
		await prisma.chat.create({
			data: {
				id: chatId,
				title: "test",
				chatParticipants: {
					create: users.slice(0, 2).map((userId) => ({ userId })),
				},
			},
		});
		await a.contribute({
			...input,
			id: null,
			prompt: "Today?",
			answer: { text: "private" },
		});
		const pending = await b.status(input);
		assert.equal(pending?.state, "invited");
		assert.ok(pending);
		assert.ok(!JSON.stringify(pending).includes("private"));
		const round = { ...input, id: pending.id };
		await assert.rejects(b.reveal(round), { code: "CONFLICT" });
		await assert.rejects(
			a.contribute({ ...round, answer: { text: "again" } }),
			{ code: "CONFLICT" },
		);
		await assert.rejects(other.status(input), { code: "NOT_FOUND" });
		const photo = (
			await sharp({
				create: { width: 10, height: 10, channels: 3, background: "red" },
			})
				.jpeg()
				.toBuffer()
		).toString("base64");
		const reply = () => b.contribute({ ...round, answer: { photo } });
		const results = await Promise.allSettled([reply(), reply()]);
		assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
		assert.equal((await b.reveal(round)).theirs, "text:private");
		assert.match((await a.reveal(round)).theirs, /^data:image\/jpeg/);
		await assert.rejects(other.reveal(round), { code: "NOT_FOUND" });
		await b.contribute({
			...round,
			prompt: "New round",
			answer: { text: "next" },
		});
		const replacement = await a.status(input);
		assert.ok(replacement);
		assert.equal(replacement.state, "invited");
		await assert.rejects(a.reveal(round), { code: "CONFLICT" });
		await a.dismiss({ ...input, id: replacement.id });
		assert.equal(await b.status(input), null);
		const send = () => a.sendPhoto({ ...input, photo });
		await assert.rejects(send(), { code: "FORBIDDEN" });
		await b.bind({ ...input, enabled: true });
		await send();
		assert.ok((await b.latest(input))?.photo);
		assert.equal(await a.latest(input), null);
		await b.bind({ ...input, enabled: false });
		await assert.rejects(send(), { code: "FORBIDDEN" });
		await prisma.userBlock.create({
			data: { blockerId: users[0], blockedId: users[1] },
		});
		await assert.rejects(b.reveal(round), { code: "FORBIDDEN" });
	} finally {
		await prisma.chatParticipant.deleteMany({ where: input });
		await prisma.chat.deleteMany({ where: { id: chatId } });
		await prisma.user.deleteMany({ where: { id: { in: users } } });
		await prisma.$disconnect();
	}
});
