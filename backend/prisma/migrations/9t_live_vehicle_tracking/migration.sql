-- Add VehiclePosition telemetry metadata (runId, accuracyMeters, source).
-- Additive only: preserves existing users, drivers, runs, and historical VehiclePosition rows.

ALTER TABLE "VehiclePosition" ADD COLUMN IF NOT EXISTS "runId" TEXT;
ALTER TABLE "VehiclePosition" ADD COLUMN IF NOT EXISTS "accuracyMeters" DOUBLE PRECISION;
ALTER TABLE "VehiclePosition" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'DRIVER_WEB';
CREATE INDEX IF NOT EXISTS "VehiclePosition_runId_timestamp_idx" ON "VehiclePosition"("runId", "timestamp");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VehiclePosition_runId_fkey') THEN
    ALTER TABLE "VehiclePosition" ADD CONSTRAINT "VehiclePosition_runId_fkey" FOREIGN KEY ("runId") REFERENCES "OperationRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
