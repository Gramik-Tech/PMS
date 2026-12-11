-- CreateEnum
CREATE TYPE "EmployeeLocation" AS ENUM ('NOIDA', 'LUCKNOW');

-- AlterTable
ALTER TABLE "EmployeeProfile" ADD COLUMN "location" "EmployeeLocation" NOT NULL DEFAULT 'NOIDA';

-- CreateIndex
CREATE INDEX "EmployeeProfile_location_idx" ON "EmployeeProfile"("location");
