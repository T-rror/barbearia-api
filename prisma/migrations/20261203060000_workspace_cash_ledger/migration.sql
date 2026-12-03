CREATE TYPE "CashKind" AS ENUM ('RECEIPT','EXPENSE','REVERSAL');
CREATE TABLE "CashEntry" (
 "id" UUID PRIMARY KEY, "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE RESTRICT,
 "actorId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
 "bookingId" UUID UNIQUE REFERENCES "TenantBooking"("id") ON DELETE RESTRICT,
 "reversalOfId" UUID UNIQUE REFERENCES "CashEntry"("id") ON DELETE RESTRICT,
 "kind" "CashKind" NOT NULL, "amountCents" INTEGER NOT NULL, "description" TEXT NOT NULL,
 "method" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CashEntry_valid_kind" CHECK (
 ("kind"='RECEIPT' AND "bookingId" IS NOT NULL AND "reversalOfId" IS NULL AND "amountCents">=0) OR
 ("kind"='EXPENSE' AND "bookingId" IS NULL AND "reversalOfId" IS NULL AND "amountCents"<0) OR
 ("kind"='REVERSAL' AND "bookingId" IS NULL AND "reversalOfId" IS NOT NULL))
);
CREATE INDEX "CashEntry_workspaceId_createdAt_idx" ON "CashEntry"("workspaceId","createdAt");
