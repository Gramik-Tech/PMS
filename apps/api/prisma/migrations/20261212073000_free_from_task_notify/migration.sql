-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'FREE_FROM_TASK';

-- CreateTable
CREATE TABLE "EmployeeFreeFromTaskWatch" (
    "employeeId" TEXT NOT NULL,
    "freeSince" TIMESTAMP(3) NOT NULL,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeFreeFromTaskWatch_pkey" PRIMARY KEY ("employeeId")
);

-- CreateIndex
CREATE INDEX "EmployeeFreeFromTaskWatch_freeSince_idx" ON "EmployeeFreeFromTaskWatch"("freeSince");

-- CreateIndex
CREATE INDEX "EmployeeFreeFromTaskWatch_lastNotifiedAt_idx" ON "EmployeeFreeFromTaskWatch"("lastNotifiedAt");

-- AddForeignKey
ALTER TABLE "EmployeeFreeFromTaskWatch" ADD CONSTRAINT "EmployeeFreeFromTaskWatch_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
