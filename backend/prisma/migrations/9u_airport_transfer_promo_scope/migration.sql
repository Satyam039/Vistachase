-- Preserve existing PRIVATE promo codes' ability to apply to airport transfers
-- after introducing the explicit "AIRPORT_TRANSFER" scope.
-- Additive data migration only (appliesTo is already String[]).
UPDATE "PromoCode"
SET "appliesTo" = array_append("appliesTo", 'AIRPORT_TRANSFER')
WHERE 'PRIVATE' = ANY("appliesTo")
  AND NOT ('AIRPORT_TRANSFER' = ANY("appliesTo"));
