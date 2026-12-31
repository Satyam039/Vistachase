-- Live chat spam protection (owner, 2026-12-31). Additive only.
-- LiveChat: the guest's IP (so staff can Block it) and why a chat was closed (SPAM / BLOCKED).
-- BlockedSender: automatic blocks are marked and lapse at expiresAt; manual blocks never expire.
ALTER TABLE "BlockedSender" ADD COLUMN IF NOT EXISTS "auto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BlockedSender" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "LiveChat" ADD COLUMN IF NOT EXISTS "closedReason" TEXT;
ALTER TABLE "LiveChat" ADD COLUMN IF NOT EXISTS "ip" TEXT;
