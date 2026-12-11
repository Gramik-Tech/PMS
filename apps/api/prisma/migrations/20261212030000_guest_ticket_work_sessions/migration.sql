-- AlterTable
ALTER TABLE "GuestTicket" ADD COLUMN IF NOT EXISTS "actualHours" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE IF NOT EXISTS "GuestTicketWorkSession" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestTicketWorkSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GuestTicketWorkSession_ticketId_idx" ON "GuestTicketWorkSession"("ticketId");
CREATE INDEX IF NOT EXISTS "GuestTicketWorkSession_employeeId_isActive_idx" ON "GuestTicketWorkSession"("employeeId", "isActive");
CREATE INDEX IF NOT EXISTS "GuestTicketWorkSession_employeeId_startedAt_idx" ON "GuestTicketWorkSession"("employeeId", "startedAt");
CREATE INDEX IF NOT EXISTS "GuestTicketWorkSession_startedAt_idx" ON "GuestTicketWorkSession"("startedAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GuestTicketWorkSession" ADD CONSTRAINT "GuestTicketWorkSession_ticketId_fkey"
    FOREIGN KEY ("ticketId") REFERENCES "GuestTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "GuestTicketWorkSession" ADD CONSTRAINT "GuestTicketWorkSession_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
