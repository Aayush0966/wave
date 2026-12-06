ALTER TABLE "PushDevice" ADD COLUMN "quietHours" JSONB;

CREATE TABLE "SavedMessage" (
    "userId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedMessage_pkey" PRIMARY KEY ("userId", "messageId"),
    CONSTRAINT "SavedMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SavedMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SavedMessage_messageId_idx" ON "SavedMessage"("messageId");
