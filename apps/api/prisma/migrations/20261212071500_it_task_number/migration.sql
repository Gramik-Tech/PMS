-- Location-wise task IDs: Lucknow GR-TL-001+, Noida GR-TN-001+
ALTER TABLE "ItTask" ADD COLUMN IF NOT EXISTS "taskNumber" TEXT;

WITH ranked AS (
  SELECT
    t.id,
    CASE
      WHEN COALESCE(assignee."location"::text, creator."location"::text, 'NOIDA') = 'LUCKNOW'
        THEN 'GR-TL'
      ELSE 'GR-TN'
    END AS prefix,
    ROW_NUMBER() OVER (
      PARTITION BY
        CASE
          WHEN COALESCE(assignee."location"::text, creator."location"::text, 'NOIDA') = 'LUCKNOW'
            THEN 'GR-TL'
          ELSE 'GR-TN'
        END
      ORDER BY t."createdAt" ASC, t.id ASC
    ) AS seq
  FROM "ItTask" t
  LEFT JOIN LATERAL (
    SELECT e."location"
    FROM "ItTaskAssignment" a
    JOIN "EmployeeProfile" e ON e.id = a."employeeId"
    WHERE a."taskId" = t.id
    ORDER BY a."isPrimary" DESC, a."assignedAt" ASC
    LIMIT 1
  ) assignee ON true
  LEFT JOIN "EmployeeProfile" creator
    ON creator."userId" = t."createdById"
   AND creator."deletedAt" IS NULL
  WHERE t."taskNumber" IS NULL
)
UPDATE "ItTask" t
SET "taskNumber" = ranked.prefix || '-' || LPAD(ranked.seq::text, 3, '0')
FROM ranked
WHERE t.id = ranked.id;

CREATE UNIQUE INDEX IF NOT EXISTS "ItTask_taskNumber_key" ON "ItTask"("taskNumber");
CREATE INDEX IF NOT EXISTS "ItTask_taskNumber_idx" ON "ItTask"("taskNumber");
