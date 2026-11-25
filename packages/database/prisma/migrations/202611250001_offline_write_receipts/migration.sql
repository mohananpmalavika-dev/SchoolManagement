CREATE TABLE "offline_write_receipts" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "commandId" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "httpStatus" INTEGER,
  "response" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "offline_write_receipts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "offline_write_receipts_status_check" CHECK ("status" IN ('IN_PROGRESS', 'COMPLETED', 'REJECTED', 'UNCERTAIN'))
);
CREATE UNIQUE INDEX "offline_write_receipts_tenantId_userId_commandId_key" ON "offline_write_receipts"("tenantId", "userId", "commandId");
CREATE INDEX "offline_write_receipts_tenantId_userId_createdAt_idx" ON "offline_write_receipts"("tenantId", "userId", "createdAt");
