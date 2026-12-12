-- CreateEnum
CREATE TYPE "AutomatedReportKind" AS ENUM ('MORNING', 'EVENING', 'TEST', 'PREVIEW', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('SENT', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "AutomatedReportSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "morningEnabled" BOOLEAN NOT NULL DEFAULT true,
    "eveningEnabled" BOOLEAN NOT NULL DEFAULT true,
    "morningTime" TEXT NOT NULL DEFAULT '10:00',
    "eveningTime" TEXT NOT NULL DEFAULT '19:00',
    "toEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "locationFilter" TEXT,
    "employeeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "workingDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "sendIndividual" BOOLEAN NOT NULL DEFAULT false,
    "sendConsolidated" BOOLEAN NOT NULL DEFAULT true,
    "lastMorningSentDate" TEXT,
    "lastEveningSentDate" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "AutomatedReportSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDeliveryLog" (
    "id" TEXT NOT NULL,
    "kind" "AutomatedReportKind" NOT NULL,
    "subject" TEXT NOT NULL,
    "toEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "EmailDeliveryStatus" NOT NULL,
    "error" TEXT,
    "reportDate" TEXT,
    "triggeredBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_createdAt_idx" ON "EmailDeliveryLog"("createdAt");

-- CreateIndex
CREATE INDEX "EmailDeliveryLog_kind_createdAt_idx" ON "EmailDeliveryLog"("kind", "createdAt");
