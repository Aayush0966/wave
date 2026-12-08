ALTER TABLE "MessageAttachment"
  ADD COLUMN "storage" TEXT,
  ADD COLUMN "objectKey" TEXT,
  ADD COLUMN "sizeBytes" INTEGER,
  ADD COLUMN "mimeType" TEXT;

CREATE UNIQUE INDEX "MessageAttachment_objectKey_key" ON "MessageAttachment"("objectKey");

CREATE TABLE "DirectVideoUpload" (
  "id" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "chatId" TEXT NOT NULL,
  "clientMessageId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "storage" TEXT NOT NULL,
  "providerId" TEXT,
  "fileSize" INTEGER NOT NULL,
  "mimeType" TEXT NOT NULL,
  "content" TEXT,
  "replyToId" TEXT,
  "expiresAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  CONSTRAINT "DirectVideoUpload_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DirectVideoUpload_objectKey_key" ON "DirectVideoUpload"("objectKey");
CREATE UNIQUE INDEX "DirectVideoUpload_senderId_clientMessageId_key" ON "DirectVideoUpload"("senderId", "clientMessageId");
CREATE INDEX "DirectVideoUpload_expiresAt_idx" ON "DirectVideoUpload"("expiresAt");
