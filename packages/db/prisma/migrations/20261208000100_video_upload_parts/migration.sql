CREATE TABLE "VideoUploadPart" (
    "senderId" TEXT NOT NULL,
    "clientMessageId" TEXT NOT NULL,
    "partIndex" INTEGER NOT NULL,
    "totalBytes" INTEGER NOT NULL,
    "mediaType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoUploadPart_pkey" PRIMARY KEY ("senderId", "clientMessageId", "partIndex"),
    CONSTRAINT "VideoUploadPart_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "ChatParticipant"("_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "VideoUploadPart_expiresAt_idx" ON "VideoUploadPart"("expiresAt");
