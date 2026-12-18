"use client";

import { useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Star, Trash2 } from "lucide-react";
import { deletePostAction, setPostStatusAction } from "@/app/admin/actions";
import { CATEGORIES } from "@/data/categories";
import { getChildNode, getGroup, getPillar } from "@/data/taxonomy";
import { inputClass, secondaryButton } from "@/components/admin/styles";
import type { Article, TaxonomyPillar } from "@/lib/types";

type StatusFilter = "all" | "published" | "draft";

export function PostsTable({
  articles,
  taxonomy,
}: {
  articles: Article[];
  taxonomy: TaxonomyPillar[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [group, setGroup] = useState("all");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const availableGroups = useMemo(
    () => (category !== "all" ? getPillar(taxonomy, category)?.groups ?? [] : []),
    [category, taxonomy],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles.filter((a) => {
      const isDraft = a.status === "draft";
      if (status === "published" && isDraft) return false;
      if (status === "draft" && !isDraft) return false;
      if (category !== "all" && a.category !== category) return false;
      if (group !== "all" && a.group !== group) return false;
      if (
        q &&
        !`${a.title} ${a.slug} ${a.group ?? ""} ${a.childNode ?? ""} ${a.tags.join(" ")}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [articles, query, status, category, group]);

  function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const result = await action();
      setConfirming(null);
      setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.error ?? "Failed" });
      router.refresh();
    });
  }

  return (
    <div className="mt-6">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="block">
          <span className="sr-only">Search posts</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, address, group or tag"
            className={`${inputClass} mt-0`}
          />
        </label>
        <label className="block">
          <span className="sr-only">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className={`${inputClass} mt-0`}
          >
            <option value="all">All posts</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Section</span>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setGroup("all");
            }}
            className={`${inputClass} mt-0`}
          >
            <option value="all">All sections</option>
            {CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Parent Group</span>
          <select
            value={group}
            disabled={availableGroups.length === 0}
            onChange={(e) => setGroup(e.target.value)}
            className={`${inputClass} mt-0 disabled:opacity-50`}
          >
            <option value="all">All groups</option>
            {availableGroups.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {message && (
        <p
          role="status"
          className={`mt-4 rounded-md px-3 py-2 text-sm ${
            message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </p>
      )}

      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
        {rows.length === 0 && (
          <li className="p-6 text-center text-sm text-ink-muted">No posts match.</li>
        )}
        {rows.map((a) => {
          const isDraft = a.status === "draft";
          const categoryLabel = CATEGORIES.find((c) => c.slug === a.category)?.label ?? a.category;
          const groupLabel = a.group ? getGroup(taxonomy, a.category, a.group)?.group.label : undefined;
          const childLabel =
            a.group && a.childNode
              ? getChildNode(taxonomy, a.category, a.group, a.childNode)?.child.label
              : undefined;
          return (
            <li key={a.slug} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded bg-surface-muted">
                  <Image src={a.coverImage} alt="" fill sizes="80px" className="object-cover" />
                </div>
                <div className="min-w-0">
                  <Link
                    href={`/admin/posts/${a.slug}/edit`}
                    className="line-clamp-2 font-medium text-ink hover:text-terracotta hover:underline"
                  >
                    {a.title}
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold uppercase tracking-wide ${
                        isDraft ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {isDraft ? "Draft" : "Published"}
                    </span>
                    <span>
                      {categoryLabel}
                      {groupLabel ? ` › ${groupLabel}` : ""}
                      {childLabel ? ` › ${childLabel}` : ""}
                    </span>
                    <span>Updated {a.updatedAt}</span>
                    {a.leadStory && (
                      <span className="inline-flex items-center gap-0.5 text-terracotta">
                        <Star className="h-3 w-3" aria-hidden="true" /> Home lead story
                      </span>
                    )}
                    {!a.leadStory && a.featured && <span className="text-terracotta">Featured</span>}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Link href={`/admin/posts/${a.slug}/edit`} className={secondaryButton}>
                  <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                </Link>
                <a
                  href={isDraft ? `/admin/posts/${a.slug}/preview` : `/guides/${a.slug}`}
                  target="_blank"
                  rel="noopener"
                  className={secondaryButton}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" /> {isDraft ? "Preview" : "View"}
                </a>
                <button
                  type="button"
                  disabled={pending}
                  className={secondaryButton}
                  onClick={() =>
                    run(
                      () => setPostStatusAction(a.slug, isDraft ? "published" : "draft"),
                      isDraft ? `"${a.title}" is now live.` : `"${a.title}" is hidden from the site (draft).`,
                    )
                  }
                >
                  {isDraft ? "Publish" : "Unpublish"}
                </button>
                {confirming === a.slug ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={pending}
                      className="inline-flex min-h-[40px] items-center rounded-md bg-red-700 px-3 text-sm font-semibold text-white"
                      onClick={() => run(() => deletePostAction(a.slug), `"${a.title}" was deleted.`)}
                    >
                      Yes, delete
                    </button>
                    <button type="button" className={secondaryButton} onClick={() => setConfirming(null)}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete ${a.title}`}
                    className={secondaryButton}
                    onClick={() => setConfirming(a.slug)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
