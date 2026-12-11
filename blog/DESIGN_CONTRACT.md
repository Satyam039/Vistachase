# Tourism Banff — Blog-Only Design Contract

## Scope
Standalone Next.js editorial publication (`tourismbanff.com`) synthesized from `thebanffblog.com`, `explorecanmore.ca`, and the `Tourism Banff V3.0` developer specification.

- **Target viewports:** `320px`, `390px`, `768px`, `1024px`, `1440px`
- **Themes:** Light (`#F5F2E9` / `#FFFFFF` / `#20372C` / `#202421` / `#B66C47`) default + Dark (`#182420` / `#263830` / `#B6D1B7` / `#F5F2E9` / `#D9A47D`), persisted and system-aware.
- **Typography:** `Instrument Serif` (headlines) + `Inter` (16–18px body and UI).
- **Accessibility:** WCAG 2.2 AA contrast, visible focus indicators, keyboard navigation, semantic landmarks, reduced motion support, 44px minimum touch targets.
- **Truth & Commercial Guardrails:** No personal founder bylines; no official tourism authority claims; no fabricated ratings, prices, availability, or unverified 2027 dates; explicit `Related Company` and `Affiliate` (`rel="sponsored"`) labels.

## Content States
- **Loading:** Route-level `loading.tsx` skeleton grid reserving card aspect ratios (`16/10`) to prevent CLS.
- **Empty:** Search/filter zero-result card with active filter summary and one-click reset + fallback hub links.
- **Error:** Custom `not-found.tsx` and `error.tsx` recovery UI with search and main hub navigation.
- **Partial:** Articles without partner offers or <2 headings omit optional TOC/offer panels cleanly (empty ad slots hidden).
- **Success:** Filterable results counter, active filter chips, and persisted theme toggle announcement.
- **Permission:** Public pages are read-only. `/admin` (posts, pictures, site settings) needs the admin sign-in; see `ADMIN.md`.
