// "Customize your itinerary": a private trip the guest builds by picking places, activities, days and
// pace, sent to the team as a request (owner, 2026-12-10: "custom booking option like Banff Elite";
// Banff Elite's /customise-your-itinerary is a request form, not a self-serve checkout).
// Import-free: the backend reads the same lists (@site/customItinerary) and accepts only these values.

export const CUSTOM_ITINERARY_PATH = "/customise-your-itinerary";

export const CUSTOM_PLACES = [
  "Banff town",
  "Lake Louise",
  "Moraine Lake",
  "Johnston Canyon",
  "Lake Minnewanka",
  "Emerald Lake (Yoho)",
  "Natural Bridge & Kicking Horse River",
  "Takakkaw Falls",
  "Peyto Lake",
  "Bow Lake",
  "Columbia Icefield",
  "Athabasca & Sunwapta Falls",
  "Jasper town",
  "Maligne Lake",
  "Canmore",
  "Kananaskis",
] as const;

export const CUSTOM_ACTIVITIES = [
  "Banff Gondola",
  "Lake Minnewanka cruise",
  "Columbia Icefield Ice Explorer",
  "Columbia Icefield Skywalk",
  "Maligne Lake cruise",
  "Canoeing",
  "Easy hikes",
  "Wildlife spotting",
  "Photography stops",
  "Hot springs",
] as const;

export const CUSTOM_PACES = [
  { value: "relaxed", label: "Relaxed", note: "Fewer stops, more time at each" },
  { value: "balanced", label: "Balanced", note: "A good mix of sights and time" },
  { value: "full", label: "See it all", note: "As much as the day allows" },
] as const;

export const CUSTOM_OCCASIONS = ["Holiday", "Honeymoon", "Proposal", "Anniversary", "Birthday", "Family trip", "Corporate group"] as const;

export const CUSTOM_MAX_DAYS = 7;
