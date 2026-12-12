import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Custom booking links | Vista Chase Admin",
  robots: { index: false, follow: false },
};

export default function AdminCustomLinksLayout({ children }: { children: React.ReactNode }) {
  return children;
}
