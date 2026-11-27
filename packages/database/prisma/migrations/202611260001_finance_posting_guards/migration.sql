-- A journal's initial lines must be inserted by the same transaction that
-- created it. Even a balanced pair cannot be appended to an old posting.
CREATE FUNCTION finance_guard_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE posting_xid BIGINT;
BEGIN
  SELECT xmin::text::BIGINT INTO posting_xid FROM "finance_journals"
    WHERE "id" = NEW."journalId" AND "tenantId" = NEW."tenantId";
  IF posting_xid IS DISTINCT FROM (txid_current() % 4294967296) THEN
    RAISE EXCEPTION 'Posted journals are immutable; cannot append lines';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "finance_line_insert_guard" BEFORE INSERT ON "finance_journal_lines"
  FOR EACH ROW EXECUTE FUNCTION finance_guard_line_insert();
