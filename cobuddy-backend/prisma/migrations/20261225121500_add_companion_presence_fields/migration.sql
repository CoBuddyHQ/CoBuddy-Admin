-- Persist companion presence fields from ordered, idempotent Companion -> Admin sync.
ALTER TABLE "Companion"
  ADD COLUMN IF NOT EXISTS "isOnline" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "isAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "presenceReason" TEXT,
  ADD COLUMN IF NOT EXISTS "presenceUpdatedAt" TIMESTAMP(3);
