// "Customize your itinerary" (frontend /customise-your-itinerary): the guest's picks, sent with a
// normal enquiry (POST /api/enquiries, same spam checks) and written into the team's email and the
// saved message, so Admin → Messages shows them without a new table. Values are the shared lists in
// frontend/src/lib/customItinerary.ts; anything else is refused.

import { z } from "zod";
import {
  CUSTOM_ACTIVITIES,
  CUSTOM_MAX_DAYS,
  CUSTOM_OCCASIONS,
  CUSTOM_PACES,
  CUSTOM_PLACES,
} from "@site/customItinerary";

export const CUSTOM_ITINERARY_SERVICE = "Custom itinerary";

const paceValues = CUSTOM_PACES.map((p) => p.value) as [string, ...string[]];

export const customItinerarySchema = z.object({
  places: z.array(z.enum(CUSTOM_PLACES)).min(1).max(CUSTOM_PLACES.length),
  activities: z.array(z.enum(CUSTOM_ACTIVITIES)).max(CUSTOM_ACTIVITIES.length).optional().default([]),
  days: z.coerce.number().int().min(1).max(CUSTOM_MAX_DAYS),
  pace: z.enum(paceValues),
  occasion: z.enum(CUSTOM_OCCASIONS).optional().or(z.literal("")),
  nationality: z.string().trim().max(80).optional().or(z.literal("")),
});

export type CustomItinerary = z.infer<typeof customItinerarySchema>;

/** The lines staff read first, in the email and at the top of the saved message. */
export function customItineraryLines(c: CustomItinerary): string[] {
  const pace = CUSTOM_PACES.find((p) => p.value === c.pace);
  const unique = <T>(list: readonly T[]) => [...new Set(list)];
  return [
    `Service: ${CUSTOM_ITINERARY_SERVICE}`,
    `Tour days: ${c.days}`,
    `Places: ${unique(c.places).join(", ")}`,
    c.activities.length ? `Activities: ${unique(c.activities).join(", ")}` : "Activities: none chosen",
    `Pace: ${pace ? `${pace.label} (${pace.note.toLowerCase()})` : c.pace}`,
    c.occasion ? `Occasion: ${c.occasion}` : null,
    c.nationality ? `Nationality: ${c.nationality}` : null,
  ].filter((l): l is string => l !== null);
}
