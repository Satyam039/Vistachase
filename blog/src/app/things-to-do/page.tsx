import type { Metadata } from "next";
import { CategoryHubView } from "@/components/CategoryHubView";

export const metadata: Metadata = {
  title: "Things to Do — Hikes, Lakes & Scenic Drives",
  description:
    "Trail guides, Icefields Parkway stops, photography timing, and seasonal Rockies excursions.",
  alternates: { canonical: "/things-to-do" },
};

export default function ThingsToDoPage() {
  return <CategoryHubView category="things-to-do" />;
}
