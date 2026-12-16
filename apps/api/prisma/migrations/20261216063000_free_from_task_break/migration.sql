-- Track break so free-from-task notifications are suppressed while on break.
ALTER TABLE "EmployeeFreeFromTaskWatch" ADD COLUMN "onBreak" BOOLEAN NOT NULL DEFAULT false;
