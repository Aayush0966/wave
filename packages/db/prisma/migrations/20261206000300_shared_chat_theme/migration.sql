-- System notices in the conversation (theme and nickname changes).
ALTER TYPE "MessageType" ADD VALUE 'SYSTEM';

-- A theme both people in the chat see.
ALTER TABLE "Chat" ADD COLUMN "theme" TEXT;
