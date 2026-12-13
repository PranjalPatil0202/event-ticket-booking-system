BEGIN;

-- Keep the existing public timestamp usable as a strong per-event version.
CREATE FUNCTION advance_event_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."updatedAt" := GREATEST(NEW."updatedAt", OLD."updatedAt" + INTERVAL '1 millisecond');
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Event_advance_version"
BEFORE UPDATE ON "Event"
FOR EACH ROW EXECUTE FUNCTION advance_event_version();

CREATE TABLE "MutationReceipt" (
  "userId" UUID NOT NULL,
  "operation" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "result" JSONB,
  CONSTRAINT "MutationReceipt_pkey" PRIMARY KEY ("userId", "operation", "key"),
  CONSTRAINT "MutationReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
