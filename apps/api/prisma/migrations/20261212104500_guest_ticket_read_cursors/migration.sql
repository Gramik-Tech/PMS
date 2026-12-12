-- CreateTable
CREATE TABLE "GuestTicketReadCursor" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "readerKey" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestTicketReadCursor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GuestTicketReadCursor_readerKey_idx" ON "GuestTicketReadCursor"("readerKey");

-- CreateIndex
CREATE UNIQUE INDEX "GuestTicketReadCursor_ticketId_readerKey_key" ON "GuestTicketReadCursor"("ticketId", "readerKey");

-- AddForeignKey
ALTER TABLE "GuestTicketReadCursor" ADD CONSTRAINT "GuestTicketReadCursor_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "GuestTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
