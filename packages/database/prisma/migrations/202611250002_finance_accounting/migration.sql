-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "creditedAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "refundedAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "hrms_employee_bank_accounts" ADD COLUMN     "updatedBy" TEXT,
ADD COLUMN     "verifiedBy" TEXT;

-- CreateTable
CREATE TABLE "finance_accounts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "isBank" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "finance_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_journals" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "postingDate" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_journal_lines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debit" INTEGER NOT NULL DEFAULT 0,
    "credit" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "finance_journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_credit_notes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_refunds" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_expenses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "payee" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "expenseAccountId" TEXT NOT NULL,
    "settlementAccountId" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdBy" TEXT NOT NULL,
    "postedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_bank_statements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "openingBalance" INTEGER NOT NULL,
    "closingBalance" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdBy" TEXT NOT NULL,
    "closedBy" TEXT,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "finance_bank_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_bank_statement_lines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "journalLineId" TEXT,

    CONSTRAINT "finance_bank_statement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "finance_accounts_tenantId_code_key" ON "finance_accounts"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "finance_accounts_id_tenantId_key" ON "finance_accounts"("id", "tenantId");

-- CreateIndex
CREATE INDEX "finance_journals_tenantId_postingDate_idx" ON "finance_journals"("tenantId", "postingDate");

-- CreateIndex
CREATE UNIQUE INDEX "finance_journals_tenantId_source_sourceId_key" ON "finance_journals"("tenantId", "source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_journals_id_tenantId_key" ON "finance_journals"("id", "tenantId");

-- CreateIndex
CREATE INDEX "finance_journal_lines_tenantId_accountId_idx" ON "finance_journal_lines"("tenantId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_journal_lines_id_tenantId_key" ON "finance_journal_lines"("id", "tenantId");

-- CreateIndex
CREATE INDEX "finance_credit_notes_tenantId_invoiceId_idx" ON "finance_credit_notes"("tenantId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_credit_notes_tenantId_reference_key" ON "finance_credit_notes"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "finance_refunds_tenantId_paymentId_idx" ON "finance_refunds"("tenantId", "paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_refunds_tenantId_reference_key" ON "finance_refunds"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "finance_expenses_tenantId_status_idx" ON "finance_expenses"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "finance_expenses_tenantId_reference_key" ON "finance_expenses"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "finance_bank_statements_tenantId_accountId_endDate_idx" ON "finance_bank_statements"("tenantId", "accountId", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "finance_bank_statements_tenantId_reference_key" ON "finance_bank_statements"("tenantId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "finance_bank_statements_id_tenantId_key" ON "finance_bank_statements"("id", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_bank_statement_lines_journalLineId_key" ON "finance_bank_statement_lines"("journalLineId");

-- CreateIndex
CREATE INDEX "finance_bank_statement_lines_tenantId_statementId_idx" ON "finance_bank_statement_lines"("tenantId", "statementId");

-- CreateIndex
CREATE UNIQUE INDEX "finance_bank_statement_lines_journalLineId_tenantId_key" ON "finance_bank_statement_lines"("journalLineId", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_id_tenantId_key" ON "invoices"("id", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_id_tenantId_key" ON "payments"("id", "tenantId");

-- AddForeignKey
ALTER TABLE "finance_accounts" ADD CONSTRAINT "finance_accounts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_journals" ADD CONSTRAINT "finance_journals_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_journalId_tenantId_fkey" FOREIGN KEY ("journalId", "tenantId") REFERENCES "finance_journals"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_journal_lines_accountId_tenantId_fkey" FOREIGN KEY ("accountId", "tenantId") REFERENCES "finance_accounts"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_credit_notes" ADD CONSTRAINT "finance_credit_notes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_credit_notes" ADD CONSTRAINT "finance_credit_notes_invoiceId_tenantId_fkey" FOREIGN KEY ("invoiceId", "tenantId") REFERENCES "invoices"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_refunds" ADD CONSTRAINT "finance_refunds_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_refunds" ADD CONSTRAINT "finance_refunds_paymentId_tenantId_fkey" FOREIGN KEY ("paymentId", "tenantId") REFERENCES "payments"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_expenses" ADD CONSTRAINT "finance_expenses_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_expenses" ADD CONSTRAINT "finance_expenses_expenseAccountId_tenantId_fkey" FOREIGN KEY ("expenseAccountId", "tenantId") REFERENCES "finance_accounts"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_expenses" ADD CONSTRAINT "finance_expenses_settlementAccountId_tenantId_fkey" FOREIGN KEY ("settlementAccountId", "tenantId") REFERENCES "finance_accounts"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_bank_statements" ADD CONSTRAINT "finance_bank_statements_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_bank_statements" ADD CONSTRAINT "finance_bank_statements_accountId_tenantId_fkey" FOREIGN KEY ("accountId", "tenantId") REFERENCES "finance_accounts"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_bank_statement_lines" ADD CONSTRAINT "finance_bank_statement_lines_statementId_tenantId_fkey" FOREIGN KEY ("statementId", "tenantId") REFERENCES "finance_bank_statements"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_bank_statement_lines" ADD CONSTRAINT "finance_bank_statement_lines_journalLineId_tenantId_fkey" FOREIGN KEY ("journalLineId", "tenantId") REFERENCES "finance_journal_lines"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Money and posting invariants also apply to non-API database writers.
ALTER TABLE "finance_journal_lines" ADD CONSTRAINT "finance_line_one_side"
  CHECK (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0));
ALTER TABLE "finance_credit_notes" ADD CONSTRAINT "finance_credit_positive" CHECK ("amount" > 0);
ALTER TABLE "finance_refunds" ADD CONSTRAINT "finance_refund_positive" CHECK ("amount" > 0);
ALTER TABLE "finance_expenses" ADD CONSTRAINT "finance_expense_positive" CHECK ("amount" > 0);
ALTER TABLE "finance_bank_statement_lines" ADD CONSTRAINT "finance_statement_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "finance_accounts" ADD CONSTRAINT "finance_account_type"
  CHECK ("type" IN ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE') AND (NOT "isBank" OR "type" = 'ASSET'));
ALTER TABLE "invoices" ADD CONSTRAINT "invoice_credit_amount_valid"
  CHECK ("creditedAmount" >= 0 AND "creditedAmount" <= "totalAmount");
ALTER TABLE "payments" ADD CONSTRAINT "payment_refund_amount_valid"
  CHECK ("refundedAmount" >= 0 AND "refundedAmount" <= "amount");
CREATE UNIQUE INDEX "finance_payroll_payment_reference_unique" ON "finance_journals" ("tenantId", "reference") WHERE "source" = 'PAYROLL_PAYMENT';

CREATE FUNCTION finance_assert_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_id TEXT;
BEGIN
  IF TG_TABLE_NAME = 'finance_journals' THEN target_id := NEW."id";
  ELSE target_id := NEW."journalId"; END IF;
  IF EXISTS (SELECT 1 FROM "finance_journals" WHERE "id" = target_id) AND
     (SELECT COUNT(*) < 2 OR COALESCE(SUM("debit"::BIGINT - "credit"::BIGINT), 0) <> 0
      FROM "finance_journal_lines" WHERE "journalId" = target_id) THEN
    RAISE EXCEPTION 'Journal must contain at least two balanced lines';
  END IF;
  RETURN NEW;
END; $$;
CREATE CONSTRAINT TRIGGER "finance_journal_balance" AFTER INSERT ON "finance_journals"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_assert_balanced();
CREATE CONSTRAINT TRIGGER "finance_line_balance" AFTER INSERT ON "finance_journal_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_assert_balanced();

CREATE FUNCTION finance_immutable_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Posted journals are immutable; create a reversing journal'; END; $$;
CREATE TRIGGER "finance_journal_immutable" BEFORE UPDATE OR DELETE ON "finance_journals"
  FOR EACH ROW EXECUTE FUNCTION finance_immutable_posting();
CREATE TRIGGER "finance_line_immutable" BEFORE UPDATE OR DELETE ON "finance_journal_lines"
  FOR EACH ROW EXECUTE FUNCTION finance_immutable_posting();

