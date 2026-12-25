-- Additive durable outbox for Admin-to-mobile state synchronization.
CREATE TABLE IF NOT EXISTS "admin_sync_outbox" (
  "id" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "targetService" TEXT NOT NULL,
  "targetUrl" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastHttpStatus" INTEGER,
  "lastError" TEXT,
  "nextRetryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "syncedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_sync_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_sync_outbox_idempotencyKey_key"
  ON "admin_sync_outbox"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "admin_sync_outbox_status_nextRetryAt_idx"
  ON "admin_sync_outbox"("status", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "admin_sync_outbox_resourceType_resourceId_idx"
  ON "admin_sync_outbox"("resourceType", "resourceId");
