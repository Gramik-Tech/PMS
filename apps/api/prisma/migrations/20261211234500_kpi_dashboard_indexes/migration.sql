-- Non-destructive indexes for KPI performance dashboard aggregations
CREATE INDEX IF NOT EXISTS "ItTaskWorkSession_employeeId_startedAt_idx"
  ON "ItTaskWorkSession"("employeeId", "startedAt");

CREATE INDEX IF NOT EXISTS "ItTaskWorkSession_startedAt_idx"
  ON "ItTaskWorkSession"("startedAt");

CREATE INDEX IF NOT EXISTS "ItTaskStatusHistory_toStatus_createdAt_idx"
  ON "ItTaskStatusHistory"("toStatus", "createdAt");

CREATE INDEX IF NOT EXISTS "ItTask_category_idx"
  ON "ItTask"("category");

CREATE INDEX IF NOT EXISTS "GuestTicket_resolvedAt_idx"
  ON "GuestTicket"("resolvedAt");
