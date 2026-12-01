CREATE TABLE "institution_profiles" (
  "tenantId" TEXT PRIMARY KEY,
  "types" TEXT[] NOT NULL DEFAULT ARRAY['SCHOOL']::TEXT[],
  "gradeBands" JSONB NOT NULL,
  "gradingConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "institution_profiles_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "institution_profiles_version_check" CHECK ("version" > 0)
);
CREATE TABLE "institution_records" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "studentId" TEXT,
  "data" JSONB NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "institution_records_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "institution_records_student_fkey" FOREIGN KEY ("studentId", "tenantId") REFERENCES "students"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "institution_records_status_check" CHECK ("status" IN ('DRAFT','ACTIVE','COMPLETED','CANCELLED')),
  CONSTRAINT "institution_records_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "institution_records_tenantId_kind_code_key" ON "institution_records"("tenantId", "kind", "code");
CREATE UNIQUE INDEX "institution_records_id_tenantId_key" ON "institution_records"("id", "tenantId");
CREATE INDEX "institution_records_tenantId_kind_status_idx" ON "institution_records"("tenantId", "kind", "status");
CREATE INDEX "institution_records_tenantId_studentId_idx" ON "institution_records"("tenantId", "studentId");
