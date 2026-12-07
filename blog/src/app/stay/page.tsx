import type { Metadata } from "next";
import { CategoryHubView } from "@/components/CategoryHubView";

export const metadata: Metadata = {
  title: "Where to Stay — Banff, Lake Louise & Canmore Guides",
  description:
    "Editorial accommodation comparisons for Banff, Lake Louise, and Canmore, including base-town pros and cons.",
  alternates: { canonical: "/stay" },
};

export default function StayPage() {
  return (
    <CategoryHubView
      category="stay"
      extraNotice={{
        title: "No fabricated hotel rates or live availability",
        body: "Tourism Banff focuses on location trade-offs, transit convenience, and seasonal lodging patterns. Always confirm real-time room inventory and cancellation terms directly on property or approved partner booking pages.",
      }}
    />
  );
}
