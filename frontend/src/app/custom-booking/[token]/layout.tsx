import type { Metadata } from "next";

// A customer's private booking link: never indexed or followed.
export const metadata: Metadata = {
  title: "Your private trip | Vista Chase",
  robots: { index: false, follow: false },
};

export default function CustomBookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
