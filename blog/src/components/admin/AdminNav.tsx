"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, FileText, Image as ImageIcon, ListTree, LogOut, Plus, Settings } from "lucide-react";
import { logoutAction } from "@/app/admin/actions";

const LINKS = [
  { href: "/admin", label: "Posts", icon: FileText, match: (p: string) => p === "/admin" || (p.startsWith("/admin/posts/") && !p.endsWith("/new")) },
  { href: "/admin/posts/new", label: "New post", icon: Plus, match: (p: string) => p === "/admin/posts/new" },
  { href: "/admin/menu", label: "Menu", icon: ListTree, match: (p: string) => p.startsWith("/admin/menu") },
  { href: "/admin/media", label: "Pictures", icon: ImageIcon, match: (p: string) => p.startsWith("/admin/media") },
  { href: "/admin/settings", label: "Settings", icon: Settings, match: (p: string) => p.startsWith("/admin/settings") },
];

export function AdminNav({ siteName, email }: { siteName: string; email: string }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/admin" className="mr-2 flex flex-col leading-tight">
          <span className="text-sm font-semibold uppercase tracking-[0.08em] text-ink">{siteName}</span>
          <span className="text-[11px] uppercase tracking-[0.14em] text-terracotta">Admin</span>
        </Link>
        <nav aria-label="Admin" className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {LINKS.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium ${
                  active ? "bg-evergreen text-evergreen-ink" : "text-ink hover:bg-surface-muted"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a
            href="/"
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm text-ink-muted hover:bg-surface-muted"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">View site</span>
          </a>
          <form action={logoutAction}>
            <button
              type="submit"
              title={`Signed in as ${email}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border px-3 text-sm text-ink hover:bg-surface-muted"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
