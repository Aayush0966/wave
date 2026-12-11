ALTER TABLE "LiveLocation"
  ADD COLUMN "timelineTimeZone" TEXT,
  ADD COLUMN "timelineStartedAt" TIMESTAMP(3);

CREATE TABLE "LiveLocationPoint" (
  "chatId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "sampledAt" TIMESTAMP(3) NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  CONSTRAINT "LiveLocationPoint_pkey" PRIMARY KEY ("chatId", "ownerId", "day", "sampledAt"),
  CONSTRAINT "LiveLocationPoint_share_fkey" FOREIGN KEY ("chatId", "ownerId")
    REFERENCES "LiveLocation"("chatId", "ownerId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "LiveLocationPoint_sampledAt_idx" ON "LiveLocationPoint"("sampledAt");
