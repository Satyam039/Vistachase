import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Booking & Passenger Reports | Vista Chase Admin",
  description: "Filter bookings and export passenger and payment reports as Excel or CSV.",
  robots: { index: false, follow: false },
};

export default function AdminReportsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
