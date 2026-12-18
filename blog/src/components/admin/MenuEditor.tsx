"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { saveMenuAction } from "@/app/admin/actions";
import { card, inputClass, primaryButton, secondaryButton } from "@/components/admin/styles";
import type { TaxonomyPillar } from "@/lib/types";

export type PostCounts = Record<string, { published: number; total: number }>;

interface ChildDraft {
  key: string;
  slug: string;
  label: string;
  hidden: boolean;
}

interface GroupDraft extends ChildDraft {
  description: string;
  children: ChildDraft[];
}

interface PillarDraft {
  slug: string;
  label: string;
  groups: GroupDraft[];
}

let counter = 0;
const newKey = () => `m${++counter}`;

function toDraft(tree: TaxonomyPillar[]): PillarDraft[] {
  return tree.map((p) => ({
    slug: p.slug,
    label: p.label,
    groups: p.groups.map((g) => ({
      key: newKey(),
      slug: g.slug,
      label: g.label,
      description: g.description ?? "",
      hidden: Boolean(g.hidden),
      children: g.children.map((c) => ({ key: newKey(), slug: c.slug, label: c.label, hidden: Boolean(c.hidden) })),
    })),
  }));
}

function move<T>(list: T[], index: number, by: number): T[] {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}

function Status({
  count,
  hidden,
  kind,
}: {
  count?: { published: number; total: number };
  hidden: boolean;
  kind: "group" | "item";
}) {
  const published = count?.published ?? 0;
  const drafts = (count?.total ?? 0) - published;
  const posts = `${published} post${published === 1 ? "" : "s"}`;
  let text = kind === "group" ? `In menu · ${posts}` : "Not on site yet (no published posts)";
  let tone = kind === "group" ? "bg-emerald-100 text-emerald-900" : "bg-surface-muted text-ink-muted";
  if (hidden) {
    text = "Hidden by you";
    tone = "bg-amber-100 text-amber-900";
  } else if (kind === "item" && published > 0) {
    text = `On group page · ${posts}`;
    tone = "bg-emerald-100 text-emerald-900";
  }
  return (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${tone}`}>
      {text}
      {drafts > 0 ? ` · ${drafts} draft${drafts === 1 ? "" : "s"}` : ""}
    </span>
  );
}

const iconButton = "rounded p-1.5 text-ink-muted hover:bg-surface-muted disabled:opacity-30";

export function MenuEditor({ taxonomy, counts }: { taxonomy: TaxonomyPillar[]; counts: PostCounts }) {
  const router = useRouter();
  const [tree, setTree] = useState(() => toDraft(taxonomy));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function updatePillar(slug: string, change: (p: PillarDraft) => PillarDraft) {
    setDirty(true);
    setMessage(null);
    setTree((t) => t.map((p) => (p.slug === slug ? change(p) : p)));
  }

  function updateGroup(pillarSlug: string, key: string, change: (g: GroupDraft) => GroupDraft) {
    updatePillar(pillarSlug, (p) => ({ ...p, groups: p.groups.map((g) => (g.key === key ? change(g) : g)) }));
  }

  function save() {
    setMessage(null);
    const payload = tree.map((p) => ({
      slug: p.slug,
      label: p.label,
      groups: p.groups.map((g) => ({
        slug: g.slug,
        label: g.label,
        description: g.description,
        hidden: g.hidden,
        children: g.children.map((c) => ({ slug: c.slug, label: c.label, hidden: c.hidden })),
      })),
    }));
    startTransition(async () => {
      const result = await saveMenuAction(payload);
      if (result.ok) {
        setDirty(false);
        setMessage({ ok: true, text: "Saved. The website menu is updated." });
        router.refresh();
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  }

  const saveBar = (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending || !dirty} className={primaryButton} onClick={save}>
        {pending ? "Saving…" : "Save menu"}
      </button>
      {dirty && <span className="text-xs text-amber-800">Unsaved changes</span>}
      {message && (
        <span
          role={message.ok ? "status" : "alert"}
          className={`rounded-md px-3 py-1.5 text-sm ${
            message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </span>
      )}
    </div>
  );

  return (
    <div className="mt-6 space-y-4">
      <div className="sticky top-[64px] z-20 -mx-1 rounded-lg bg-canvas/95 px-1 py-2 backdrop-blur-sm">{saveBar}</div>

      {tree.map((pillar) => {
        const pillarOpen = open[pillar.slug] ?? false;
        return (
          <section key={pillar.slug} className={card} aria-label={pillar.label}>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                aria-expanded={pillarOpen}
                aria-label={`${pillarOpen ? "Close" : "Open"} ${pillar.label}`}
                onClick={() => setOpen((o) => ({ ...o, [pillar.slug]: !pillarOpen }))}
                className={iconButton}
              >
                <ChevronDown className={`h-5 w-5 transition-transform ${pillarOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <label className="min-w-[200px] flex-1">
                <span className="sr-only">Menu name</span>
                <input
                  value={pillar.label}
                  onChange={(e) => updatePillar(pillar.slug, (p) => ({ ...p, label: e.target.value }))}
                  className={`${inputClass} mt-0 font-semibold`}
                  maxLength={40}
                />
              </label>
              <span className="text-xs text-ink-muted">
                {pillar.groups.length} groups ·{" "}
                {pillar.groups.filter((g) => !g.hidden).length} in menu
              </span>
            </div>

            {pillarOpen && (
              <div className="mt-4 space-y-3">
                {pillar.groups.map((group, gi) => {
                  const groupId = `${pillar.slug}/${group.slug}`;
                  const groupCount = group.slug ? counts[groupId] : undefined;
                  const groupOpen = open[group.key] ?? false;
                  const locked = (groupCount?.total ?? 0) > 0;
                  return (
                    <div key={group.key} className="rounded-md border border-border bg-canvas p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-expanded={groupOpen}
                          aria-label={`${groupOpen ? "Close" : "Open"} ${group.label || "group"}`}
                          onClick={() => setOpen((o) => ({ ...o, [group.key]: !groupOpen }))}
                          className={iconButton}
                        >
                          <ChevronDown className={`h-4 w-4 transition-transform ${groupOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                        </button>
                        <input
                          value={group.label}
                          onChange={(e) => updateGroup(pillar.slug, group.key, (g) => ({ ...g, label: e.target.value }))}
                          aria-label="Group name"
                          placeholder="Group name"
                          className={`${inputClass} mt-0 min-w-[180px] flex-1`}
                          maxLength={80}
                        />
                        <Status count={groupCount} hidden={group.hidden} kind="group" />
                        <div className="flex">
                          <button type="button" aria-label="Move group up" disabled={gi === 0} className={iconButton}
                            onClick={() => updatePillar(pillar.slug, (p) => ({ ...p, groups: move(p.groups, gi, -1) }))}>
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button type="button" aria-label="Move group down" disabled={gi === pillar.groups.length - 1} className={iconButton}
                            onClick={() => updatePillar(pillar.slug, (p) => ({ ...p, groups: move(p.groups, gi, 1) }))}>
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button type="button" aria-label={group.hidden ? "Show group in menu" : "Hide group from menu"}
                            title={group.hidden ? "Show in menu" : "Hide from menu"} className={iconButton}
                            onClick={() => updateGroup(pillar.slug, group.key, (g) => ({ ...g, hidden: !g.hidden }))}>
                            {group.hidden ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          </button>
                          <button type="button" aria-label="Delete group" disabled={locked || pillar.groups.length === 1}
                            title={locked ? "Has posts: move them first" : "Delete group"}
                            className="rounded p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-30"
                            onClick={() => updatePillar(pillar.slug, (p) => ({ ...p, groups: p.groups.filter((g) => g.key !== group.key) }))}>
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {groupOpen && (
                        <div className="mt-3 space-y-2 pl-2 sm:pl-9">
                          <input
                            value={group.description}
                            onChange={(e) => updateGroup(pillar.slug, group.key, (g) => ({ ...g, description: e.target.value }))}
                            aria-label="Group description"
                            placeholder="Short description shown on the group's page (optional)"
                            className={`${inputClass} mt-0 text-xs`}
                            maxLength={300}
                          />
                          <ul className="space-y-1.5">
                            {group.children.map((child, ci) => {
                              const childCount = group.slug && child.slug ? counts[`${groupId}/${child.slug}`] : undefined;
                              const childLocked = (childCount?.total ?? 0) > 0;
                              const setChild = (change: (c: ChildDraft) => ChildDraft) =>
                                updateGroup(pillar.slug, group.key, (g) => ({
                                  ...g,
                                  children: g.children.map((c) => (c.key === child.key ? change(c) : c)),
                                }));
                              return (
                                <li key={child.key} className="flex flex-wrap items-center gap-2">
                                  <input
                                    value={child.label}
                                    onChange={(e) => setChild((c) => ({ ...c, label: e.target.value }))}
                                    aria-label="Item name"
                                    placeholder="Item name"
                                    className={`${inputClass} mt-0 min-w-[160px] flex-1 py-1.5`}
                                    maxLength={80}
                                  />
                                  <Status count={childCount} hidden={child.hidden} kind="item" />
                                  <div className="flex">
                                    <button type="button" aria-label="Move item up" disabled={ci === 0} className={iconButton}
                                      onClick={() => updateGroup(pillar.slug, group.key, (g) => ({ ...g, children: move(g.children, ci, -1) }))}>
                                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                    <button type="button" aria-label="Move item down" disabled={ci === group.children.length - 1} className={iconButton}
                                      onClick={() => updateGroup(pillar.slug, group.key, (g) => ({ ...g, children: move(g.children, ci, 1) }))}>
                                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                    <button type="button" aria-label={child.hidden ? "Show item on site" : "Hide item from site"}
                                      title={child.hidden ? "Show in menu" : "Hide from menu"} className={iconButton}
                                      onClick={() => setChild((c) => ({ ...c, hidden: !c.hidden }))}>
                                      {child.hidden ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                                    </button>
                                    <button type="button" aria-label="Delete item" disabled={childLocked || group.children.length === 1}
                                      title={childLocked ? "Has posts: move them first" : "Delete item"}
                                      className="rounded p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-30"
                                      onClick={() => updateGroup(pillar.slug, group.key, (g) => ({ ...g, children: g.children.filter((c) => c.key !== child.key) }))}>
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                          <button type="button" className={secondaryButton}
                            onClick={() => updateGroup(pillar.slug, group.key, (g) => ({
                              ...g,
                              children: [...g.children, { key: newKey(), slug: "", label: "", hidden: false }],
                            }))}>
                            <Plus className="h-4 w-4" aria-hidden="true" /> Add item
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => {
                    const key = newKey();
                    updatePillar(pillar.slug, (p) => ({
                      ...p,
                      groups: [
                        ...p.groups,
                        { key, slug: "", label: "", description: "", hidden: false, children: [{ key: newKey(), slug: "", label: "", hidden: false }] },
                      ],
                    }));
                    setOpen((o) => ({ ...o, [key]: true }));
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add group to {pillar.label}
                </button>
              </div>
            )}
          </section>
        );
      })}

      {saveBar}
    </div>
  );
}
