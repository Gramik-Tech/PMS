-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TASK_CHAT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EMPLOYEE_CHAT';

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmployeeDirectMessage" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "EmployeeDirectMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmployeeChatReadCursor" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "readerId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeChatReadCursor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ItTaskReadCursor" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "readerId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItTaskReadCursor_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX IF NOT EXISTS "EmployeeDirectMessage_employeeId_createdAt_idx" ON "EmployeeDirectMessage"("employeeId", "createdAt");
CREATE INDEX IF NOT EXISTS "EmployeeDirectMessage_authorId_idx" ON "EmployeeDirectMessage"("authorId");
CREATE INDEX IF NOT EXISTS "EmployeeChatReadCursor_readerId_idx" ON "EmployeeChatReadCursor"("readerId");
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeChatReadCursor_employeeId_readerId_key" ON "EmployeeChatReadCursor"("employeeId", "readerId");
CREATE INDEX IF NOT EXISTS "ItTaskReadCursor_readerId_idx" ON "ItTaskReadCursor"("readerId");
CREATE UNIQUE INDEX IF NOT EXISTS "ItTaskReadCursor_taskId_readerId_key" ON "ItTaskReadCursor"("taskId", "readerId");
CREATE INDEX IF NOT EXISTS "ItTaskComment_taskId_createdAt_idx" ON "ItTaskComment"("taskId", "createdAt");

-- FKs
DO $$ BEGIN
  ALTER TABLE "EmployeeDirectMessage" ADD CONSTRAINT "EmployeeDirectMessage_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeDirectMessage" ADD CONSTRAINT "EmployeeDirectMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeChatReadCursor" ADD CONSTRAINT "EmployeeChatReadCursor_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeChatReadCursor" ADD CONSTRAINT "EmployeeChatReadCursor_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ItTaskReadCursor" ADD CONSTRAINT "ItTaskReadCursor_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "ItTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ItTaskReadCursor" ADD CONSTRAINT "ItTaskReadCursor_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
