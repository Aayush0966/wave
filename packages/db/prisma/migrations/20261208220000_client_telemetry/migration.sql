CREATE TABLE "ClientVersion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "appVersion" TEXT NOT NULL,
    "versionCode" INTEGER NOT NULL,
    "runtimeVersion" TEXT,
    "updateId" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClientVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClientVersion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ClientVersion_userId_platform_key" ON "ClientVersion"("userId", "platform");
CREATE INDEX "ClientVersion_versionCode_idx" ON "ClientVersion"("versionCode");

CREATE TABLE "ClientErrorReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "platform" TEXT,
    "appVersion" TEXT,
    "versionCode" INTEGER,
    "summary" TEXT NOT NULL,
    "entryCount" INTEGER NOT NULL,
    "entries" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientErrorReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClientErrorReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("_id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ClientErrorReport_userId_idx" ON "ClientErrorReport"("userId");
CREATE INDEX "ClientErrorReport_receivedAt_idx" ON "ClientErrorReport"("receivedAt");

CREATE TABLE "UpdateManifest" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "versionCode" INTEGER NOT NULL,
    "apkUrl" TEXT NOT NULL,
    "apkSize" INTEGER,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UpdateManifest_pkey" PRIMARY KEY ("id")
);
