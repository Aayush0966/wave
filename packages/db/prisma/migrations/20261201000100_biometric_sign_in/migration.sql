CREATE TABLE "biometric_credential" (
  "id" TEXT NOT NULL,
  "verifier" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "biometric_credential_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "biometric_credential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "biometric_credential_userId_idx" ON "biometric_credential"("userId");
