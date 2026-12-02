-- Academic records reuse the existing tenant/student constraints and version guards.
-- These indexes also protect issuance/approval against simultaneous requests.
CREATE UNIQUE INDEX "institution_active_regulation_batch_key"
  ON "institution_records"("tenantId", ("data"->>'batchId'))
  WHERE "kind"='academic-regulations' AND "status"='ACTIVE';
CREATE UNIQUE INDEX "institution_active_transfer_course_key"
  ON "institution_records"("tenantId", "studentId", ("data"->'snapshot'->>'batchId'), ("data"->'snapshot'->>'courseId'))
  WHERE "kind"='credit-transfers' AND "status"='ACTIVE';
CREATE UNIQUE INDEX "institution_active_degree_batch_key"
  ON "institution_records"("tenantId", "studentId", ("data"->>'batchId'))
  WHERE "kind"='credentials' AND "status"='ACTIVE' AND "data"->>'documentType'='DEGREE';
