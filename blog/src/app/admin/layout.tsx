import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { currentAdmin } from "@/lib/admin/auth";
import { getSettings } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await currentAdmin();
  if (!admin) return <div className="min-h-screen bg-canvas">{children}</div>;
  const settings = await getSettings();
  return (
    <div className="min-h-screen bg-canvas">
      <AdminNav siteName={settings.siteName} email={admin} />
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
    </div>
  );
}
