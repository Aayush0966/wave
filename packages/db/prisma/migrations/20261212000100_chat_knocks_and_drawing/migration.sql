ALTER TABLE "PushDevice" ADD COLUMN "knocksEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ChatKnockPreference" (
    "participantId" TEXT PRIMARY KEY REFERENCES "ChatParticipant"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
    "allowed" BOOLEAN NOT NULL DEFAULT false,
    "lastKnockedAt" TIMESTAMP(3)
);

CREATE TABLE "DrawingRound" (
    "chatId" TEXT PRIMARY KEY REFERENCES "Chat"("_id") ON DELETE CASCADE ON UPDATE CASCADE,
    "id" TEXT NOT NULL,
    "drawerId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'drawing',
    "strokes" JSONB,
    "guesses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "solved" BOOLEAN NOT NULL DEFAULT false
);
