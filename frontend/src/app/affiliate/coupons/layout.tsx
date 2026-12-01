import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Coupons | Vista Chase Affiliate Portal",
  description: "Coupon codes the Vista Chase team created for you, and how to request one.",
  robots: { index: false, follow: false },
};

export default function AffiliateCouponsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
