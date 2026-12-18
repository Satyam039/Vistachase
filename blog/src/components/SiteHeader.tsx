"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, Moon, Search, Sun, X } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import type { MenuPillar } from "@/lib/types";

export function SiteHeader({
  siteName,
  tagline,
  menu,
}: {
  siteName: string;
  tagline: string;
  menu: MenuPillar[];
}) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedPillar, setExpandedPillar] = useState<string | null>(menu[0]?.slug ?? null);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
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

  // The admin panel has its own header.
  if (pathname.startsWith("/admin")) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-start">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="site-navigation-drawer"
            aria-label="Open navigation menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted sm:px-3"
          >
            <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="hidden text-xs uppercase tracking-wider md:inline">Menu</span>
          </button>
        </div>

        <Link href="/" className="flex min-w-0 flex-col items-center text-center leading-tight">
          <span className="whitespace-nowrap text-base font-semibold uppercase tracking-[0.06em] text-ink sm:text-xl sm:tracking-[0.1em] lg:text-2xl">
            {siteName}
          </span>
          {tagline && (
            <span className="mt-0.5 whitespace-nowrap text-[10px] text-ink-muted sm:text-xs">
              {tagline}
            </span>
          )}
        </Link>

        <div className="flex items-center justify-end gap-1 sm:gap-2">
          <Link
            href="/search"
            aria-label="Search guides and destinations"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted sm:px-3"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Search</span>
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
        </div>
      </div>

      {menuOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/50" onClick={() => setMenuOpen(false)}>
            <div
              id="site-navigation-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Site navigation"
              className="mr-auto flex h-full w-full max-w-xs flex-col overflow-y-auto border-r border-border bg-canvas p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border pb-4">
                <span className="text-base font-semibold uppercase tracking-[0.08em] text-ink">
                  {siteName}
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

              {/* Menu: only sections that have published posts (Admin -> Menu edits the tree). */}
              <nav aria-label="Primary" className="mt-6 flex flex-col gap-2">
                {menu.map((pillar) => {
                  const active =
                    pathname === pillar.href ||
                    pathname.startsWith(`${pillar.href}/`) ||
                    pathname.startsWith(`/topics/${pillar.slug}/`);
                  const isExpanded = expandedPillar === pillar.slug;

                  return (
                    <div
                      key={pillar.slug}
                      className="overflow-hidden rounded-lg border border-border bg-surface"
                    >
                      <div className="flex items-center justify-between">
                        <Link
                          href={pillar.href}
                          aria-current={active ? "page" : undefined}
                          className={`flex min-h-[44px] flex-1 items-center px-3 text-base font-medium ${
                            active
                              ? "bg-evergreen text-evergreen-ink"
                              : "text-ink hover:bg-surface-muted"
                          }`}
                        >
                          {pillar.label}
                        </Link>
                        {pillar.groups.length > 0 && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Show ${pillar.label} topics`}
                            onClick={() => setExpandedPillar(isExpanded ? null : pillar.slug)}
                            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-l border-border ${
                              active
                                ? "bg-evergreen text-evergreen-ink"
                                : "text-ink-muted hover:bg-surface-muted"
                            }`}
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>

                      {isExpanded && pillar.groups.length > 0 && (
                        <ul className="border-t border-border bg-canvas/70 px-2 py-2">
                          {pillar.groups.map((group) => {
                            const groupKey = `${pillar.slug}/${group.slug}`;
                            const groupActive = pathname === group.href;
                            const groupOpen = expandedGroup === groupKey;
                            return (
                              <li key={group.slug}>
                                <div className="flex items-center">
                                  <Link
                                    href={group.href}
                                    aria-current={groupActive ? "page" : undefined}
                                    className={`flex min-h-[40px] flex-1 items-center rounded-md px-2.5 text-sm transition-colors ${
                                      groupActive
                                        ? "bg-surface-muted font-medium text-terracotta"
                                        : "text-ink hover:bg-surface-muted"
                                    }`}
                                  >
                                    {group.label}
                                  </Link>
                                  {group.children.length > 0 && (
                                    <button
                                      type="button"
                                      aria-expanded={groupOpen}
                                      aria-label={`Show ${group.label} pages`}
                                      onClick={() => setExpandedGroup(groupOpen ? null : groupKey)}
                                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted"
                                    >
                                      <ChevronDown
                                        className={`h-4 w-4 transition-transform ${groupOpen ? "rotate-180" : ""}`}
                                        aria-hidden="true"
                                      />
                                    </button>
                                  )}
                                </div>
                                {groupOpen && group.children.length > 0 && (
                                  <ul className="mb-1 ml-3 border-l border-border pl-2">
                                    {group.children.map((child) => (
                                      <li key={child.slug}>
                                        <Link
                                          href={child.href}
                                          className="flex min-h-[36px] items-center rounded-md px-2.5 text-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                                        >
                                          {child.label}
                                        </Link>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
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
          </div>,
          document.body,
        )}
    </header>
  );
}
