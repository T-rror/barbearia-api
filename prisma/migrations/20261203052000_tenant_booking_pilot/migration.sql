-- Additive only; legacy appointments remain untouched.
ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "bookingEnabled" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS "bookingOpen" INTEGER NOT NULL DEFAULT 540,
 ADD COLUMN IF NOT EXISTS "bookingClose" INTEGER NOT NULL DEFAULT 1080,
 ADD COLUMN IF NOT EXISTS "bookingDays" INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6];
CREATE TABLE IF NOT EXISTS "TenantBooking" (
 "id" UUID PRIMARY KEY, "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE RESTRICT,
 "professionalId" UUID NOT NULL REFERENCES "Professional"("id") ON DELETE RESTRICT,
 "serviceId" UUID NOT NULL REFERENCES "ServiceItem"("id") ON DELETE RESTRICT,
 "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
 "startAt" TIMESTAMP(3) NOT NULL, "endAt" TIMESTAMP(3) NOT NULL,
 "serviceName" TEXT NOT NULL, "professionalName" TEXT NOT NULL, "priceCents" INTEGER NOT NULL,
 "status" "Status" NOT NULL DEFAULT 'PENDENTE', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TenantBooking_interval_check" CHECK ("endAt" > "startAt")
);
CREATE INDEX IF NOT EXISTS "TenantBooking_workspaceId_professionalId_startAt_idx" ON "TenantBooking"("workspaceId","professionalId","startAt");
CREATE INDEX IF NOT EXISTS "TenantBooking_userId_startAt_idx" ON "TenantBooking"("userId","startAt");
