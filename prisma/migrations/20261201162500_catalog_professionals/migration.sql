CREATE TABLE "ServiceItem" (
 "id" UUID NOT NULL,
 "name" TEXT NOT NULL,
 "priceCents" INTEGER NOT NULL CHECK ("priceCents" >= 0),
 "durationMinutes" INTEGER NOT NULL CHECK ("durationMinutes" BETWEEN 5 AND 480),
 "active" BOOLEAN NOT NULL DEFAULT true,
 CONSTRAINT "ServiceItem_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Professional" (
 "id" UUID NOT NULL,
 "name" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 CONSTRAINT "Professional_pkey" PRIMARY KEY ("id")
);
