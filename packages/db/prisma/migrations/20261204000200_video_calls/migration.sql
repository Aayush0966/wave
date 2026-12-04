CREATE TYPE "CallKind" AS ENUM ('voice', 'video');

ALTER TABLE "VoiceCall" ADD COLUMN "kind" "CallKind" NOT NULL DEFAULT 'voice';
ALTER TABLE "Message" ADD COLUMN "callKind" "CallKind";
