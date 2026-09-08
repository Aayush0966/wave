-- Add per-device build tracking so the telemetry dashboard can show which
-- devices are on which build, when each was last seen, and when each was
-- last nudged about an update. All columns are nullable: devices only fill
-- them in once they run an app version that reports them.
ALTER TABLE "PushDevice" ADD COLUMN "appVersion" TEXT;
ALTER TABLE "PushDevice" ADD COLUMN "versionCode" INTEGER;
ALTER TABLE "PushDevice" ADD COLUMN "updateId" TEXT;
ALTER TABLE "PushDevice" ADD COLUMN "lastSeenAt" TIMESTAMP(3);
ALTER TABLE "PushDevice" ADD COLUMN "lastNudgedAt" TIMESTAMP(3);

CREATE INDEX "PushDevice_versionCode_idx" ON "PushDevice"("versionCode");
