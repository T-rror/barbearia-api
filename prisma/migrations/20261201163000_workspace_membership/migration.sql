CREATE TYPE "WorkspaceStatus" AS ENUM ('DRAFT','PUBLISHED','SUSPENDED');
CREATE TYPE "MembershipRole" AS ENUM ('OWNER','MANAGER','BARBER');
CREATE TABLE "Workspace" (
 "id" UUID NOT NULL PRIMARY KEY,
 "name" TEXT NOT NULL,
 "slug" TEXT NOT NULL UNIQUE CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") BETWEEN 3 AND 60),
 "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
 "status" "WorkspaceStatus" NOT NULL DEFAULT 'DRAFT',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "Membership" (
 "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE RESTRICT,
 "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
 "role" "MembershipRole" NOT NULL,
 PRIMARY KEY ("workspaceId","userId")
);
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");
