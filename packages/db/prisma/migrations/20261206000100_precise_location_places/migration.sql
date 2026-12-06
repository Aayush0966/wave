-- AlterEnum
ALTER TYPE "MessageType" ADD VALUE 'LOCATION';

-- AlterTable
ALTER TABLE "LiveLocation" ADD COLUMN     "accuracy" DOUBLE PRECISION,
ADD COLUMN     "heading" DOUBLE PRECISION,
ADD COLUMN     "placeId" TEXT,
ADD COLUMN     "speed" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ChatPlace" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "radius" INTEGER NOT NULL DEFAULT 120,
    "alerts" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatPlace_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatPlace_chatId_idx" ON "ChatPlace"("chatId");

-- AddForeignKey
ALTER TABLE "ChatPlace" ADD CONSTRAINT "ChatPlace_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE;
