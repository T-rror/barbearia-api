ALTER TABLE "User" ADD COLUMN "passwordResetDigest" TEXT, ADD COLUMN "passwordResetExpiresAt" TIMESTAMP(3), ADD COLUMN "passwordResetRequestedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "User_passwordResetDigest_key" ON "User"("passwordResetDigest");
