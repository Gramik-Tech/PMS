-- Default departments for employee create / edit.
INSERT INTO "Department" ("id", "name", "createdAt", "updatedAt")
VALUES
  ('dept_finance', 'Finance', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('dept_it', 'IT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('dept_marketing', 'Marketing', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('dept_sales', 'Sales', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('dept_operations', 'Operations', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO UPDATE SET "deletedAt" = NULL;
