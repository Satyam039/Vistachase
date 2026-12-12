"use client";

// Admin → Custom booking data: the private booking links staff created and their payments.

import { useEffect, useState } from "react";
import { AdminHeader, StaffSignIn } from "@/components/admin/AdminHeader";
import { CustomLinksTable } from "@/components/admin/custom-links/CustomLinksTable";

const ROLES = ["ADMIN", "OPERATOR"];

export default function AdminCustomLinksDataPage() {
  const [access, setAccess] = useState<"checking" | "ok" | "denied" | "error">("checking");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) return setAccess("denied");
        if (!res.ok) return setAccess("error");
        const data = (await res.json().catch(() => ({}))) as { authenticated?: boolean; user?: { role?: string } };
        setAccess(data.authenticated && ROLES.includes(data.user?.role ?? "") ? "ok" : "denied");
      })
      .catch(() => setAccess("error"));
  }, []);

  return (
    <div className="min-h-screen bg-obsidian-50 text-obsidian-900">
      <AdminHeader current="/admin/custom-links/data" eyebrow="Bookings · Custom booking data" title="Custom booking data" subtitle="Every private booking link: who it's for, what they paid and what is still owed." />
      <div className="mx-auto max-w-7xl space-y-6 px-page py-8 sm:py-10">
        {access === "denied" && <StaffSignIn body="Sign in with an admin or operator account to see custom booking links." />}
        {access === "error" && (
          <p role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-800 ring-1 ring-red-200">
            Couldn&apos;t reach the admin service. Try again in a moment.
          </p>
        )}
        <p aria-live="polite" className={message ? "rounded-2xl bg-ocean-50 px-5 py-3 text-sm text-ocean-800" : "sr-only"}>
          {message}
        </p>
        {access === "ok" && <CustomLinksTable notify={setMessage} onDenied={() => setAccess("denied")} />}
      </div>
    </div>
  );
}
