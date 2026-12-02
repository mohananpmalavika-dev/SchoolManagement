CREATE TABLE "book_copies" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "bookId" TEXT NOT NULL,
  "accessionNumber" TEXT NOT NULL, "barcode" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "book_copies_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE CASCADE,
  CONSTRAINT "book_copies_status_check" CHECK ("status" IN ('AVAILABLE','LOANED','HELD','LOST','WITHDRAWN'))
);
CREATE UNIQUE INDEX "book_copies_tenantId_accessionNumber_key" ON "book_copies"("tenantId","accessionNumber");
CREATE UNIQUE INDEX "book_copies_tenantId_barcode_key" ON "book_copies"("tenantId","barcode");
CREATE INDEX "book_copies_tenantId_bookId_status_idx" ON "book_copies"("tenantId","bookId","status");
ALTER TABLE "book_borrowings" ADD COLUMN "copyId" TEXT,
  ADD COLUMN "finePaid" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "dailyFine" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "graceDays" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "fineCap" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "renewalCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "book_borrowings" ADD CONSTRAINT "book_borrowings_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "book_copies"("id");
CREATE UNIQUE INDEX "book_borrowings_active_copy_key" ON "book_borrowings"("copyId") WHERE "status" IN ('BORROWED','OVERDUE');
CREATE TABLE "library_policies" (
  "tenantId" TEXT PRIMARY KEY, "dailyFine" INTEGER NOT NULL DEFAULT 0, "graceDays" INTEGER NOT NULL DEFAULT 0,
  "fineCap" INTEGER NOT NULL DEFAULT 0, "loanDays" INTEGER NOT NULL DEFAULT 14, "renewalDays" INTEGER NOT NULL DEFAULT 14,
  "maxRenewals" INTEGER NOT NULL DEFAULT 1, "holdDays" INTEGER NOT NULL DEFAULT 3, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "library_reservations" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "bookId" TEXT NOT NULL, "studentId" TEXT NOT NULL,
  "copyId" TEXT, "status" TEXT NOT NULL DEFAULT 'WAITING', "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "library_reservations_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE CASCADE,
  CONSTRAINT "library_reservations_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id"),
  CONSTRAINT "library_reservations_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "book_copies"("id"),
  CONSTRAINT "library_reservations_status_check" CHECK ("status" IN ('WAITING','READY','FULFILLED','CANCELLED','EXPIRED'))
);
CREATE INDEX "library_reservations_tenantId_bookId_status_createdAt_idx" ON "library_reservations"("tenantId","bookId","status","createdAt");
CREATE INDEX "library_reservations_tenantId_studentId_idx" ON "library_reservations"("tenantId","studentId");
CREATE UNIQUE INDEX "library_reservations_active_student_book_key" ON "library_reservations"("tenantId","bookId","studentId") WHERE "status" IN ('WAITING','READY');
CREATE UNIQUE INDEX "library_reservations_ready_copy_key" ON "library_reservations"("copyId") WHERE "status"='READY';
CREATE TABLE "library_fine_payments" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "borrowingId" TEXT NOT NULL, "amount" INTEGER NOT NULL,
  "paymentMethod" TEXT NOT NULL, "reference" TEXT, "receiptNumber" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL,
  "receivedBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "library_fine_payments_borrowingId_fkey" FOREIGN KEY ("borrowingId") REFERENCES "book_borrowings"("id"),
  CONSTRAINT "library_fine_payments_amount_check" CHECK ("amount">0)
);
CREATE UNIQUE INDEX "library_fine_payments_tenantId_idempotencyKey_key" ON "library_fine_payments"("tenantId","idempotencyKey");
CREATE UNIQUE INDEX "library_fine_payments_tenantId_receiptNumber_key" ON "library_fine_payments"("tenantId","receiptNumber");
CREATE INDEX "library_fine_payments_tenantId_borrowingId_idx" ON "library_fine_payments"("tenantId","borrowingId");
-- Preserve outstanding/LOST legacy loans, even if old imported stock was inconsistent.
UPDATE "books" b SET "quantity"=GREATEST(b."quantity",(SELECT COUNT(*)::int FROM "book_borrowings" l WHERE l."bookId"=b.id AND l.status IN ('BORROWED','OVERDUE','LOST')));
INSERT INTO "book_copies"("id","tenantId","bookId","accessionNumber","barcode","status","createdAt","updatedAt")
SELECT md5(b.id||':'||n)::uuid::text,b."tenantId",b.id,'LEGACY-'||b.id||'-'||n,'LIB-'||md5(b.id||':'||n)::uuid::text,'AVAILABLE',b."createdAt",CURRENT_TIMESTAMP
FROM "books" b CROSS JOIN LATERAL generate_series(1,b.quantity) n;
WITH ranked AS (SELECT id,"bookId",status,row_number() OVER(PARTITION BY "bookId" ORDER BY "borrowDate",id) n FROM "book_borrowings" WHERE status IN ('BORROWED','OVERDUE','LOST'))
UPDATE "book_borrowings" l SET "copyId"=md5(r."bookId"||':'||r.n)::uuid::text FROM ranked r WHERE l.id=r.id;
UPDATE "book_copies" c SET status=CASE WHEN l.status='LOST' THEN 'LOST' ELSE 'LOANED' END FROM "book_borrowings" l WHERE l."copyId"=c.id;
UPDATE "books" b SET available=(SELECT COUNT(*)::int FROM "book_copies" c WHERE c."bookId"=b.id AND c.status='AVAILABLE');
