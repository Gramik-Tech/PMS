-- Accumulate free-from-task time across the IST calendar day.
ALTER TABLE "EmployeeFreeFromTaskWatch" ADD COLUMN "dailyFreeSec" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmployeeFreeFromTaskWatch" ADD COLUMN "freeDay" DATE;
