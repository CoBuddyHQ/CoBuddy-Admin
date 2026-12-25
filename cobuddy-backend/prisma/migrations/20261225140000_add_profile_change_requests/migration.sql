-- Additive table for Customer & Companion identity/photo change review requests.
CREATE TABLE IF NOT EXISTS "profile_change_requests" (
  "id" TEXT NOT NULL,
  "applicantType" TEXT NOT NULL,
  "applicantId" TEXT NOT NULL,
  "applicantName" TEXT,
  "applicantPhone" TEXT,
  "cityId" TEXT,
  "cityName" TEXT,
  "requestedFields" JSONB NOT NULL,
  "previousSnapshot" JSONB NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  "reviewNotes" TEXT,
  "reviewedByStaffId" TEXT,
  "reviewedByName" TEXT,
  "faceMatchStatus" TEXT,
  "auditLog" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "profile_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "profile_change_requests_applicantId_status_idx"
  ON "profile_change_requests"("applicantId", "status");
CREATE INDEX IF NOT EXISTS "profile_change_requests_status_createdAt_idx"
  ON "profile_change_requests"("status", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "profile_change_requests_cityId_idx"
  ON "profile_change_requests"("cityId");
