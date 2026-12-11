ALTER TYPE "MessageType" ADD VALUE 'DRAWING';
ALTER TABLE "PushDevice" ADD COLUMN "knockModes" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "DrawingRound"
  DROP CONSTRAINT "DrawingRound_pkey",
  ADD CONSTRAINT "DrawingRound_pkey" PRIMARY KEY ("id"),
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "messageId" TEXT,
  ADD CONSTRAINT "DrawingRound_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "Message"("_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "DrawingRound_messageId_key" ON "DrawingRound" ("messageId");
CREATE INDEX "DrawingRound_chatId_createdAt_id_idx" ON "DrawingRound" ("chatId", "createdAt", "id");
CREATE UNIQUE INDEX "DrawingRound_active_chat_key" ON "DrawingRound" ("chatId")
  WHERE "phase" <> 'finished';
