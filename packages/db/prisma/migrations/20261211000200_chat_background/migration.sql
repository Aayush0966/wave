CREATE TABLE "ChatBackground" (
    "chatId" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "dim" DOUBLE PRECISION,
    "photoId" TEXT,
    "photo" BYTEA,
    CONSTRAINT "ChatBackground_pkey" PRIMARY KEY ("chatId"),
    CONSTRAINT "ChatBackground_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE
);
