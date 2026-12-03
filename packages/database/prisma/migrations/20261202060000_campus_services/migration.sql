CREATE TABLE "directory_import_batches" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "filename" TEXT NOT NULL, "duplicateMode" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PREVIEW', "version" INTEGER NOT NULL DEFAULT 1,
  "rows" JSONB NOT NULL, "summary" JSONB NOT NULL, "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "directory_import_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "directory_import_batches_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "directory_import_batches_state_check" CHECK ("status" IN ('PREVIEW','COMMITTED','CANCELLED') AND "version" > 0 AND "kind" IN ('students','guardians','staff') AND "duplicateMode" IN ('ERROR','SKIP'))
);
CREATE INDEX "directory_import_batches_tenantId_createdAt_idx" ON "directory_import_batches"("tenantId","createdAt");
CREATE TABLE "campus_records" (
  "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "kind" TEXT NOT NULL, "code" TEXT NOT NULL,
  "name" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT', "version" INTEGER NOT NULL DEFAULT 1,
  "studentId" TEXT, "parentId" TEXT, "dedupeKey" TEXT, "data" JSONB NOT NULL, "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "campus_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campus_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "campus_records_studentId_tenantId_fkey" FOREIGN KEY ("studentId","tenantId") REFERENCES "students"("id","tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "campus_records_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "campus_records_id_tenantId_key" ON "campus_records"("id","tenantId");
ALTER TABLE "campus_records" ADD CONSTRAINT "campus_records_parentId_tenantId_fkey" FOREIGN KEY ("parentId","tenantId") REFERENCES "campus_records"("id","tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "campus_records_tenantId_kind_code_key" ON "campus_records"("tenantId","kind","code");
CREATE UNIQUE INDEX "campus_records_tenantId_kind_dedupeKey_key" ON "campus_records"("tenantId","kind","dedupeKey");
CREATE INDEX "campus_records_tenantId_kind_status_idx" ON "campus_records"("tenantId","kind","status");
CREATE INDEX "campus_records_tenantId_studentId_idx" ON "campus_records"("tenantId","studentId");
CREATE INDEX "campus_records_tenantId_parentId_idx" ON "campus_records"("tenantId","parentId");
CREATE UNIQUE INDEX "campus_gate_pass_active_student" ON "campus_records"("tenantId","studentId") WHERE "kind" = 'gate-passes' AND "status" IN ('APPROVED','OUT');
