import type { Metadata } from "next";
import { CategoryHubView } from "@/components/CategoryHubView";

export const metadata: Metadata = {
  title: "Eat & Drink — Coffee, Bakeries & Bow Valley Dining",
  description:
    "Practical mountain dining guides covering early-morning trailhead coffee, Banff Avenue kitchens, and Canmore taprooms.",
  alternates: { canonical: "/eat-drink" },
};

export default function EatDrinkPage() {
  return <CategoryHubView category="eat-drink" />;
}
