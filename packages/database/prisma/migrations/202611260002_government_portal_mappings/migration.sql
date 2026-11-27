CREATE TABLE "government_portal_mappings" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "templateId" TEXT NOT NULL,
  "name" TEXT NOT NULL, "officialVersion" TEXT NOT NULL, "officialSourceUrl" TEXT NOT NULL,
  "revision" INTEGER NOT NULL, "validFrom" DATE NOT NULL, "validUntil" DATE NOT NULL,
  "definition" JSONB NOT NULL, "definitionHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT', "createdBy" TEXT NOT NULL,
  "approvedBy" TEXT, "approvedAt" TIMESTAMP(3), "retiredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "government_portal_mappings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "government_mapping_dates_valid" CHECK ("validFrom" <= "validUntil"),
  CONSTRAINT "government_mapping_review_valid" CHECK (
    "status" IN ('DRAFT','APPROVED','RETIRED') AND ("status" <> 'APPROVED' OR
      ("approvedBy" IS NOT NULL AND "approvedBy" <> "createdBy" AND "approvedAt" IS NOT NULL))
  )
);
CREATE UNIQUE INDEX "government_portal_mappings_id_tenantId_key" ON "government_portal_mappings"("id","tenantId");
CREATE UNIQUE INDEX "government_portal_mapping_version_revision_key" ON "government_portal_mappings"("tenantId","templateId","officialVersion","revision");
CREATE INDEX "government_portal_mappings_tenantId_templateId_status_idx" ON "government_portal_mappings"("tenantId","templateId","status");
ALTER TABLE "compliance_exports" ADD COLUMN "mappingId" TEXT;
ALTER TABLE "compliance_exports" ADD CONSTRAINT "compliance_exports_mappingId_tenantId_fkey"
 FOREIGN KEY ("mappingId","tenantId") REFERENCES "government_portal_mappings"("id","tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION protect_government_mapping() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Portal mapping history cannot be deleted'; END IF;
 IF (to_jsonb(OLD) - ARRAY['status','approvedBy','approvedAt','retiredAt']) IS DISTINCT FROM
    (to_jsonb(NEW) - ARRAY['status','approvedBy','approvedAt','retiredAt']) THEN
   RAISE EXCEPTION 'Create a new mapping revision instead of editing its definition';
 END IF;
 IF NOT (
   (OLD."status" = 'DRAFT' AND NEW."status" = 'APPROVED' AND NEW."retiredAt" IS NULL) OR
   (OLD."status" IN ('DRAFT','APPROVED') AND NEW."status" = 'RETIRED'
     AND NEW."approvedBy" IS NOT DISTINCT FROM OLD."approvedBy"
     AND NEW."approvedAt" IS NOT DISTINCT FROM OLD."approvedAt" AND NEW."retiredAt" IS NOT NULL)
 ) THEN RAISE EXCEPTION 'Invalid portal mapping review transition'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "government_mapping_immutable" BEFORE UPDATE OR DELETE ON "government_portal_mappings"
 FOR EACH ROW EXECUTE FUNCTION protect_government_mapping();
