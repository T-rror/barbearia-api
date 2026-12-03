-- Additive: legacy catalog rows remain explicitly unscoped.
ALTER TABLE "Workspace" ADD COLUMN "brand" JSONB;
ALTER TABLE "ServiceItem" ADD COLUMN "workspaceId" UUID;
ALTER TABLE "Professional" ADD COLUMN "workspaceId" UUID;
CREATE INDEX "ServiceItem_workspaceId_idx" ON "ServiceItem"("workspaceId");
CREATE INDEX "Professional_workspaceId_idx" ON "Professional"("workspaceId");
ALTER TABLE "ServiceItem" ADD CONSTRAINT "ServiceItem_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Professional" ADD CONSTRAINT "Professional_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
