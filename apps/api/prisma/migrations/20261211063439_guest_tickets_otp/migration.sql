-- CreateEnum
CREATE TYPE "GuestTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_ON_GUEST', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "GuestTicketPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "GuestOtpPurpose" AS ENUM ('CREATE_TICKET', 'OPEN_TICKETS');

-- CreateTable
CREATE TABLE "GuestTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "requesterName" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "GuestTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "GuestTicketPriority" NOT NULL DEFAULT 'MEDIUM',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "GuestTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestTicketComment" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "authorEmail" TEXT,
    "isStaff" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestTicketComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestEmailOtp" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" "GuestOtpPurpose" NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestEmailOtp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestTicket_ticketNumber_key" ON "GuestTicket"("ticketNumber");

-- CreateIndex
CREATE INDEX "GuestTicket_email_createdAt_idx" ON "GuestTicket"("email", "createdAt");

-- CreateIndex
CREATE INDEX "GuestTicket_status_createdAt_idx" ON "GuestTicket"("status", "createdAt");

-- CreateIndex
CREATE INDEX "GuestTicketComment_ticketId_createdAt_idx" ON "GuestTicketComment"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "GuestEmailOtp_email_purpose_createdAt_idx" ON "GuestEmailOtp"("email", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "GuestEmailOtp_expiresAt_idx" ON "GuestEmailOtp"("expiresAt");

-- AddForeignKey
ALTER TABLE "GuestTicketComment" ADD CONSTRAINT "GuestTicketComment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "GuestTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
