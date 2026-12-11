-- AlterTable
ALTER TABLE "GuestTicket" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "GuestTicket" ADD COLUMN IF NOT EXISTS "assignedToId" TEXT;
ALTER TABLE "GuestTicket" ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "GuestTicketComment" ADD COLUMN IF NOT EXISTS "authorUserId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "GuestTicket_assignedToId_status_idx" ON "GuestTicket"("assignedToId", "status");
CREATE INDEX IF NOT EXISTS "GuestTicket_category_idx" ON "GuestTicket"("category");
CREATE INDEX IF NOT EXISTS "GuestTicketComment_authorUserId_idx" ON "GuestTicketComment"("authorUserId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "GuestTicket" ADD CONSTRAINT "GuestTicket_assignedToId_fkey"
    FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "GuestTicketComment" ADD CONSTRAINT "GuestTicketComment_authorUserId_fkey"
    FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
