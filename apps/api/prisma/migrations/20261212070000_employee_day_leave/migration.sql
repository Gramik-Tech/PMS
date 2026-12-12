-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "EmployeeDayLeaveType" AS ENUM ('FULL_DAY', 'HALF_DAY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmployeeDayLeave" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "leaveDate" DATE NOT NULL,
    "leaveType" "EmployeeDayLeaveType" NOT NULL DEFAULT 'FULL_DAY',
    "reason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeDayLeave_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeDayLeave_employeeId_leaveDate_key" ON "EmployeeDayLeave"("employeeId", "leaveDate");
CREATE INDEX IF NOT EXISTS "EmployeeDayLeave_leaveDate_idx" ON "EmployeeDayLeave"("leaveDate");
CREATE INDEX IF NOT EXISTS "EmployeeDayLeave_employeeId_leaveDate_idx" ON "EmployeeDayLeave"("employeeId", "leaveDate");

DO $$ BEGIN
  ALTER TABLE "EmployeeDayLeave" ADD CONSTRAINT "EmployeeDayLeave_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeDayLeave" ADD CONSTRAINT "EmployeeDayLeave_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
