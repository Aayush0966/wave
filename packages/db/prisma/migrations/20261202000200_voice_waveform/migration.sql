ALTER TABLE "MessageAttachment"
    ADD COLUMN "durationMs" INTEGER,
    ADD COLUMN "waveform" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
