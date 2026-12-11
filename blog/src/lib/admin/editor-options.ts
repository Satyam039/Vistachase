import { CATEGORIES } from "@/data/categories";
import { DESTINATIONS } from "@/data/destinations";
import { OFFERS } from "@/data/offers";
import { SEASONS } from "@/lib/admin/validate";

export function editorOptions() {
  return {
    categories: CATEGORIES.map((c) => ({ value: c.slug, label: c.label })),
    destinations: DESTINATIONS.map((d) => ({ value: d.slug, label: d.name })),
    seasons: SEASONS,
    offers: OFFERS.map((o) => ({ value: o.id, label: `${o.partner}: ${o.title}` })),
  };
}
