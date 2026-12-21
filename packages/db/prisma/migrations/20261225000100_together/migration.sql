CREATE TABLE "TogetherRound" (
  "chatId" TEXT PRIMARY KEY REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
  "id" TEXT NOT NULL,
  "starter" TEXT NOT NULL,
  "partner" TEXT NOT NULL,
  "prompt" TEXT NOT NULL,
  "first" TEXT NOT NULL,
  "second" TEXT
);

CREATE TABLE "PhotoWidget" (
  "userId" TEXT PRIMARY KEY REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
  "chatId" TEXT NOT NULL REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sender" TEXT NOT NULL,
  "photo" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "PhotoWidget_chatId_idx" ON "PhotoWidget"("chatId");
