"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Search, Sun, X } from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { useTheme } from "@/components/ThemeProvider";

export function SiteHeader() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-baseline gap-3">
          <Link
            href="/"
            className="shrink-0 whitespace-nowrap text-sm font-semibold uppercase tracking-[0.04em] text-ink sm:text-lg sm:tracking-[0.08em] lg:text-xl"
          >
            Tourism Banff
          </Link>
          <span className="hidden text-xs text-ink-muted xl:inline">
            Independent Rockies Travel Guide
          </span>
        </div>

        <nav aria-label="Primary" className="hidden lg:flex lg:items-center lg:gap-1">
          {CATEGORIES.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.slug}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-evergreen text-evergreen-ink"
                    : "text-ink hover:bg-surface-muted"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href="/search"
            aria-label="Search guides and destinations"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted sm:px-3"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Search</span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted sm:px-3"
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{theme === "light" ? "Dark" : "Light"}</span>
          </button>

          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation-drawer"
            aria-label="Open navigation menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-sm font-medium text-ink sm:px-3 lg:hidden"
          >
            <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden text-xs uppercase tracking-wider sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 lg:hidden"
          onClick={() => setMenuOpen(false)}
        >
          <div
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            className="ml-auto flex h-full w-full max-w-xs flex-col border-l border-border bg-canvas p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-4">
              <span className="text-base font-semibold uppercase tracking-[0.08em] text-ink">
                Tourism Banff
              </span>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Close navigation menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile" className="mt-6 flex flex-col gap-1">
              {CATEGORIES.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.slug}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] items-center rounded-md px-3 text-base font-medium ${
                      active
                        ? "bg-evergreen text-evergreen-ink"
                        : "text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/search"
                className="mt-2 flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-surface px-3 text-base font-medium text-ink"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Search guides
              </Link>
              <Link
                href="/editorial-policy"
                className="mt-1 flex min-h-[44px] items-center rounded-md px-3 text-sm text-ink-muted hover:bg-surface-muted"
              >
                Editorial Policy &amp; Disclosures
              </Link>
            </nav>

            <p className="mt-auto border-t border-border pt-4 text-xs leading-relaxed text-ink-muted">
              Independent Canadian Rockies travel publication. Not an official tourism authority.
            </p>
          </div>
        </div>
      )}
    </header>
  );
}
