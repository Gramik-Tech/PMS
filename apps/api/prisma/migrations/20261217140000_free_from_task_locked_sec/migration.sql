-- Keep frozen free-from-task duration while a work timer is running.
ALTER TABLE "EmployeeFreeFromTaskWatch" ADD COLUMN "lockedFreeSec" INTEGER;
