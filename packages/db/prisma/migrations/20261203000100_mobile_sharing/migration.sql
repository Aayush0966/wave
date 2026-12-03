-- CreateTable
CREATE TABLE "LiveLocation" (
    "chatId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "deviceKeyHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "sampledAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveLocation_pkey" PRIMARY KEY ("chatId","ownerId")
);

-- CreateTable
CREATE TABLE "PushDevice" (
    "token" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "mutedChatIds" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("token")
);

-- CreateIndex
CREATE INDEX "LiveLocation_deviceKeyHash_idx" ON "LiveLocation"("deviceKeyHash");

-- CreateIndex
CREATE INDEX "PushDevice_sessionId_idx" ON "PushDevice"("sessionId");

-- AddForeignKey
ALTER TABLE "LiveLocation" ADD CONSTRAINT "LiveLocation_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveLocation" ADD CONSTRAINT "LiveLocation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveLocation" ADD CONSTRAINT "LiveLocation_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("_id") ON DELETE CASCADE ON UPDATE CASCADE;

