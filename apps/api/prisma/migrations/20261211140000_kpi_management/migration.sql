-- CreateEnum
CREATE TYPE "KpiCategory" AS ENUM ('DELIVERY', 'QUALITY', 'PRODUCTIVITY', 'ATTENDANCE', 'COLLABORATION', 'CUSTOM');

-- CreateEnum
CREATE TYPE "KpiUnit" AS ENUM ('PERCENT', 'COUNT', 'HOURS', 'SCORE', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "KpiDirection" AS ENUM ('HIGHER_BETTER', 'LOWER_BETTER');

-- CreateEnum
CREATE TYPE "KpiFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY');

-- CreateEnum
CREATE TYPE "KpiSource" AS ENUM ('MANUAL', 'TASK_COMPLETION', 'ON_TIME_DELIVERY', 'ACTIVE_HOURS', 'CHECKIN_RESPONSE');

-- CreateEnum
CREATE TYPE "KpiAssignmentStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "CheckInStatus" AS ENUM ('PENDING', 'ANSWERED', 'SKIPPED');

-- CreateTable
CREATE TABLE "KpiDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "KpiCategory" NOT NULL DEFAULT 'CUSTOM',
    "unit" "KpiUnit" NOT NULL DEFAULT 'PERCENT',
    "direction" "KpiDirection" NOT NULL DEFAULT 'HIGHER_BETTER',
    "frequency" "KpiFrequency" NOT NULL DEFAULT 'MONTHLY',
    "source" "KpiSource" NOT NULL DEFAULT 'MANUAL',
    "defaultTarget" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "KpiDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiAssignment" (
    "id" TEXT NOT NULL,
    "kpiId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "targetValue" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "currentValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" "KpiAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiProgressEntry" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "recordedById" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiProgressEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkCheckIn" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "requestedById" TEXT,
    "question" TEXT NOT NULL DEFAULT 'What are you doing?',
    "status" "CheckInStatus" NOT NULL DEFAULT 'PENDING',
    "currentWork" TEXT,
    "projectId" TEXT,
    "taskId" TEXT,
    "assignmentId" TEXT,
    "progressValue" DOUBLE PRECISION,
    "blocker" TEXT,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KpiDefinition_code_key" ON "KpiDefinition"("code");

-- CreateIndex
CREATE INDEX "KpiDefinition_category_idx" ON "KpiDefinition"("category");

-- CreateIndex
CREATE INDEX "KpiDefinition_isActive_idx" ON "KpiDefinition"("isActive");

-- CreateIndex
CREATE INDEX "KpiDefinition_deletedAt_idx" ON "KpiDefinition"("deletedAt");

-- CreateIndex
CREATE INDEX "KpiAssignment_employeeId_status_idx" ON "KpiAssignment"("employeeId", "status");

-- CreateIndex
CREATE INDEX "KpiAssignment_kpiId_idx" ON "KpiAssignment"("kpiId");

-- CreateIndex
CREATE INDEX "KpiAssignment_periodStart_periodEnd_idx" ON "KpiAssignment"("periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "KpiProgressEntry_assignmentId_recordedAt_idx" ON "KpiProgressEntry"("assignmentId", "recordedAt");

-- CreateIndex
CREATE INDEX "WorkCheckIn_employeeId_status_idx" ON "WorkCheckIn"("employeeId", "status");

-- CreateIndex
CREATE INDEX "WorkCheckIn_employeeId_askedAt_idx" ON "WorkCheckIn"("employeeId", "askedAt");

-- CreateIndex
CREATE INDEX "WorkCheckIn_status_askedAt_idx" ON "WorkCheckIn"("status", "askedAt");

-- AddForeignKey
ALTER TABLE "KpiAssignment" ADD CONSTRAINT "KpiAssignment_kpiId_fkey" FOREIGN KEY ("kpiId") REFERENCES "KpiDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiAssignment" ADD CONSTRAINT "KpiAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiProgressEntry" ADD CONSTRAINT "KpiProgressEntry_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "KpiAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkCheckIn" ADD CONSTRAINT "WorkCheckIn_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkCheckIn" ADD CONSTRAINT "WorkCheckIn_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkCheckIn" ADD CONSTRAINT "WorkCheckIn_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "ItTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkCheckIn" ADD CONSTRAINT "WorkCheckIn_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "KpiAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
