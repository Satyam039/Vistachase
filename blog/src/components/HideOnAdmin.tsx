"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Hides public-site parts (like the footer) inside the admin panel. */
export function HideOnAdmin({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return <>{children}</>;
}
