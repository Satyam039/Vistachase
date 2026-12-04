import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live Fleet Map | Vista Chase Admin",
  description: "Real-time vehicle tracking and operational fleet telemetry.",
  robots: { index: false, follow: false },
};

export default function LiveFleetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
