"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from "lucide-react";
import { savePostAction } from "@/app/admin/actions";
import { ImagePicker } from "@/components/admin/ImagePicker";
import {
  card,
  helpText,
  inputClass,
  labelText,
  primaryButton,
  secondaryButton,
} from "@/components/admin/styles";
import { getGroup, getPillar } from "@/data/taxonomy";
import type { MediaItem } from "@/lib/admin/media";
import type { Article, ArticleStatus, CategorySlug, DestinationSlug, Season, TaxonomyPillar } from "@/lib/types";

interface Option<T extends string = string> {
  value: T;
  label: string;
}

interface SectionDraft {
  key: string;
  heading: string;
  body: string;
  bullets: string;
  tip: string;
  imageSrc: string;
  imageAlt: string;
  imageCaption: string;
}

interface SourceDraft {
  key: string;
  label: string;
  url: string;
}

interface Draft {
  title: string;
  slug: string;
  kicker: string;
  excerpt: string;
  category: CategorySlug;
  group: string;
  childNode: string;
  secondaryChildNodes: string[];
  destination: DestinationSlug;
  season: Season;
  tags: string;
  coverImage: string;
  coverAlt: string;
  publishedAt: string;
  featured: boolean;
  leadStory: boolean;
  byline: string;
  offerIds: string[];
  sources: SourceDraft[];
  sections: SectionDraft[];
}

let keyCounter = 0;
const newKey = () => `k${++keyCounter}`;

function slugify(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/g, "");
}

function emptySection(): SectionDraft {
  return { key: newKey(), heading: "", body: "", bullets: "", tip: "", imageSrc: "", imageAlt: "", imageCaption: "" };
}

function toDraft(article: Article | undefined, today: string, taxonomy: TaxonomyPillar[]): Draft {
  if (!article) {
    const defaultPillar = getPillar(taxonomy, "guides") ?? taxonomy[0];
    const defaultGroup = defaultPillar.groups[0];
    return {
      title: "",
      slug: "",
      kicker: "",
      excerpt: "",
      category: defaultPillar.slug,
      group: defaultGroup.slug,
      childNode: defaultGroup.children[0].slug,
      secondaryChildNodes: [],
      destination: "banff",
      season: "all-season",
      tags: "",
      coverImage: "",
      coverAlt: "",
      publishedAt: today,
      featured: false,
      leadStory: false,
      byline: "Tourism Banff Editorial",
      offerIds: [],
      sources: [],
      sections: [emptySection()],
    };
  }
  const pillar = getPillar(taxonomy, article.category) ?? taxonomy[0];
  const groupObj =
    (article.group ? getGroup(taxonomy, pillar.slug, article.group)?.group : undefined) ?? pillar.groups[0];
  const childSlug =
    article.childNode && groupObj.children.some((c) => c.slug === article.childNode)
      ? article.childNode
      : groupObj.children[0].slug;

  return {
    title: article.title,
    slug: article.slug,
    kicker: article.kicker,
    excerpt: article.excerpt,
    category: article.category,
    group: groupObj.slug,
    childNode: childSlug,
    secondaryChildNodes: article.secondaryChildNodes ?? [],
    destination: article.destination,
    season: article.season,
    tags: article.tags.join(", "),
    coverImage: article.coverImage,
    coverAlt: article.coverAlt,
    publishedAt: article.publishedAt,
    featured: article.featured,
    leadStory: Boolean(article.leadStory),
    byline: article.byline,
    offerIds: article.offerIds ?? [],
    sources: article.sources.map((s) => ({ key: newKey(), ...s })),
    sections: article.sections.map((s) => ({
      key: newKey(),
      heading: s.heading,
      body: s.paragraphs.join("\n\n"),
      bullets: (s.bullets ?? []).join("\n"),
      tip: s.tip ?? "",
      imageSrc: s.image?.src ?? "",
      imageAlt: s.image?.alt ?? "",
      imageCaption: s.image?.caption ?? "",
    })),
  };
}

function toPayload(draft: Draft, status: ArticleStatus) {
  return {
    ...draft,
    status,
    slug: draft.slug || slugify(draft.title),
    tags: draft.tags.split(",").map((t) => t.trim()).filter(Boolean),
    sources: draft.sources.map(({ label, url }) => ({ label, url })),
    sections: draft.sections.map((s) => ({
      heading: s.heading,
      paragraphs: s.body.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean),
      bullets: s.bullets.split("\n").map((b) => b.replace(/^[-•*]\s*/, "").trim()).filter(Boolean),
      tip: s.tip,
      image: s.imageSrc ? { src: s.imageSrc, alt: s.imageAlt, caption: s.imageCaption } : undefined,
    })),
  };
}

export function PostEditor({
  article,
  today,
  media: initialMedia,
  categories,
  destinations,
  seasons,
  offers,
  taxonomy,
}: {
  article?: Article;
  today: string;
  media: MediaItem[];
  categories: Option<CategorySlug>[];
  destinations: Option<DestinationSlug>[];
  seasons: Option<Season>[];
  offers: Option[];
  taxonomy: TaxonomyPillar[];
}) {
  const router = useRouter();
  const isNew = !article;
  const currentStatus: ArticleStatus = article?.status === "draft" || isNew ? "draft" : "published";
  const initial = useMemo(() => toDraft(article, today, taxonomy), [article, today, taxonomy]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [media, setMedia] = useState(initialMedia);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDirty(true);
    setDraft((d) => {
      const next = { ...d, [key]: value };
      if (key === "title" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
  }

  const currentPillar = getPillar(taxonomy, draft.category) ?? taxonomy[0];
  const currentGroup =
    currentPillar.groups.find((g) => g.slug === draft.group) ?? currentPillar.groups[0];
  const currentChild =
    currentGroup.children.find((c) => c.slug === draft.childNode) ?? currentGroup.children[0];

  function selectCategory(nextCategory: CategorySlug) {
    const nextPillar = getPillar(taxonomy, nextCategory) ?? taxonomy[0];
    const nextGroup = nextPillar.groups[0];
    setDirty(true);
    setDraft((d) => ({
      ...d,
      category: nextPillar.slug,
      group: nextGroup.slug,
      childNode: nextGroup.children[0].slug,
      secondaryChildNodes: [],
    }));
  }

  function selectGroup(nextGroupSlug: string) {
    const nextGroup = currentPillar.groups.find((g) => g.slug === nextGroupSlug);
    if (!nextGroup) return;
    setDirty(true);
    setDraft((d) => ({
      ...d,
      group: nextGroup.slug,
      childNode: nextGroup.children[0].slug,
      secondaryChildNodes: [],
    }));
  }

  function selectChild(nextChildSlug: string) {
    setDirty(true);
    setDraft((d) => ({
      ...d,
      childNode: nextChildSlug,
      secondaryChildNodes: d.secondaryChildNodes.filter((c) => c !== nextChildSlug),
    }));
  }

  function toggleSecondaryChild(slugValue: string) {
    if (slugValue === currentChild.slug) return;
    setDirty(true);
    setDraft((d) => ({
      ...d,
      secondaryChildNodes: d.secondaryChildNodes.includes(slugValue)
        ? d.secondaryChildNodes.filter((c) => c !== slugValue)
        : [...d.secondaryChildNodes, slugValue],
    }));
  }

  function setSection(key: string, patch: Partial<SectionDraft>) {
    setDirty(true);
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
  }

  function moveSection(index: number, by: number) {
    setDirty(true);
    setDraft((d) => {
      const sections = [...d.sections];
      const [item] = sections.splice(index, 1);
      sections.splice(index + by, 0, item);
      return { ...d, sections };
    });
  }

  function setSource(key: string, patch: Partial<SourceDraft>) {
    setDirty(true);
    setDraft((d) => ({ ...d, sources: d.sources.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
  }

  const addUploaded = (item: MediaItem) => setMedia((m) => [item, ...m]);

  function save(status: ArticleStatus) {
    setMessage(null);
    startTransition(async () => {
      const result = await savePostAction(toPayload(draft, status), article?.slug);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setDirty(false);
      const text =
        status === "published"
          ? "Saved. The post is live on the website."
          : "Saved as a draft. It is not on the website yet.";
      if (result.slug && result.slug !== article?.slug) {
        router.replace(`/admin/posts/${result.slug}/edit?saved=${status}`);
      } else {
        setMessage({ ok: true, text });
        router.refresh();
      }
    });
  }

  useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get("saved");
    if (saved) {
      setMessage({
        ok: true,
        text:
          saved === "published"
            ? "Saved. The post is live on the website."
            : "Saved as a draft. It is not on the website yet.",
      });
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin" className="text-sm text-ink-muted hover:underline">
            ← All posts
          </Link>
          <h1 className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
            {isNew ? "New post" : "Edit post"}
          </h1>
          {!isNew && (
            <p className="mt-1 text-xs text-ink-muted">
              {currentStatus === "published" ? "Live on the website" : "Draft — not on the website"}
              {dirty ? " · unsaved changes" : ""}
            </p>
          )}
        </div>
        {!isNew && (
          <a
            href={currentStatus === "published" ? `/guides/${article.slug}` : `/admin/posts/${article.slug}/preview`}
            target="_blank"
            rel="noopener"
            className={secondaryButton}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            {currentStatus === "published" ? "View on site" : "Preview"}
          </a>
        )}
      </div>

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`mt-4 rounded-md px-3 py-2 text-sm ${
            message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </p>
      )}

      <form
        className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
        onSubmit={(e) => {
          e.preventDefault();
          save(currentStatus === "published" ? "published" : "draft");
        }}
      >
        <div className="space-y-6">
          <section className={card}>
            <label className="block">
              <span className={labelText}>Title</span>
              <input
                value={draft.title}
                onChange={(e) => set("title", e.target.value)}
                className="mt-1 block w-full rounded-md border border-border bg-canvas px-3 py-2 text-lg font-medium text-ink placeholder:text-ink-muted/70 focus:border-terracotta focus:outline-none"
                placeholder="e.g. Lake Louise in Winter: What to Know"
                maxLength={160}
              />
            </label>
            <label className="mt-4 block">
              <span className={labelText}>Short summary</span>
              <textarea
                value={draft.excerpt}
                onChange={(e) => set("excerpt", e.target.value)}
                rows={3}
                maxLength={400}
                className={inputClass}
                placeholder="One or two sentences. Shown on post cards and in Google."
              />
            </label>
          </section>

          <div>
            <h2 className="font-sans text-lg font-semibold text-ink">Post text</h2>
            <p className={helpText}>
              Each section gets a heading in the post and in the &quot;In this guide&quot; list. Leave an empty
              line between paragraphs.
            </p>
          </div>

          {draft.sections.map((s, i) => (
            <section key={s.key} className={card} aria-label={`Section ${i + 1}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-terracotta">
                  Section {i + 1}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Move section up"
                    disabled={i === 0}
                    onClick={() => moveSection(i, -1)}
                    className="rounded p-2 text-ink-muted hover:bg-surface-muted disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move section down"
                    disabled={i === draft.sections.length - 1}
                    onClick={() => moveSection(i, 1)}
                    className="rounded p-2 text-ink-muted hover:bg-surface-muted disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove section"
                    disabled={draft.sections.length === 1}
                    onClick={() => {
                      setDirty(true);
                      setDraft((d) => ({ ...d, sections: d.sections.filter((x) => x.key !== s.key) }));
                    }}
                    className="rounded p-2 text-red-700 hover:bg-red-50 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <label className="mt-2 block">
                <span className={labelText}>Heading</span>
                <input
                  value={s.heading}
                  onChange={(e) => setSection(s.key, { heading: e.target.value })}
                  className={inputClass}
                  maxLength={200}
                />
              </label>
              <label className="mt-3 block">
                <span className={labelText}>Text</span>
                <textarea
                  value={s.body}
                  onChange={(e) => setSection(s.key, { body: e.target.value })}
                  rows={8}
                  className={`${inputClass} leading-relaxed`}
                />
              </label>
              <details className="mt-3" open={Boolean(s.bullets || s.tip || s.imageSrc)}>
                <summary className="cursor-pointer text-sm font-medium text-terracotta">
                  Bullet list, tip box and picture (optional)
                </summary>
                <label className="mt-3 block">
                  <span className={labelText}>Bullet list</span>
                  <textarea
                    value={s.bullets}
                    onChange={(e) => setSection(s.key, { bullets: e.target.value })}
                    rows={4}
                    className={inputClass}
                    placeholder="One point per line"
                  />
                </label>
                <label className="mt-3 block">
                  <span className={labelText}>Tip box</span>
                  <textarea
                    value={s.tip}
                    onChange={(e) => setSection(s.key, { tip: e.target.value })}
                    rows={2}
                    className={inputClass}
                    placeholder="A short highlighted tip"
                  />
                </label>
                <div className="mt-3">
                  <span className={labelText}>Picture</span>
                  <ImagePicker
                    label={`Picture for section ${i + 1}`}
                    value={s.imageSrc}
                    onChange={(src) => setSection(s.key, { imageSrc: src })}
                    media={media}
                    onUploaded={addUploaded}
                    allowEmpty
                  />
                  {s.imageSrc && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className={labelText}>Picture description</span>
                        <input
                          value={s.imageAlt}
                          onChange={(e) => setSection(s.key, { imageAlt: e.target.value })}
                          className={inputClass}
                          placeholder="What is in the picture"
                        />
                      </label>
                      <label className="block">
                        <span className={labelText}>Caption (optional)</span>
                        <input
                          value={s.imageCaption}
                          onChange={(e) => setSection(s.key, { imageCaption: e.target.value })}
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </details>
            </section>
          ))}

          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setDirty(true);
              setDraft((d) => ({ ...d, sections: [...d.sections, emptySection()] }));
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add section
          </button>

          <section className={card}>
            <h2 className="font-sans text-base font-semibold text-ink">Sources</h2>
            <p className={helpText}>Official pages you checked. Shown at the end of the post.</p>
            <div className="mt-3 space-y-3">
              {draft.sources.map((src) => (
                <div key={src.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    value={src.label}
                    onChange={(e) => setSource(src.key, { label: e.target.value })}
                    placeholder="Name, e.g. Parks Canada — Moraine Lake"
                    aria-label="Source name"
                    className={`${inputClass} mt-0`}
                  />
                  <input
                    value={src.url}
                    onChange={(e) => setSource(src.key, { url: e.target.value })}
                    placeholder="https://"
                    aria-label="Source web address"
                    className={`${inputClass} mt-0`}
                  />
                  <button
                    type="button"
                    aria-label="Remove source"
                    onClick={() => {
                      setDirty(true);
                      setDraft((d) => ({ ...d, sources: d.sources.filter((x) => x.key !== src.key) }));
                    }}
                    className="rounded p-2 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className={`${secondaryButton} mt-3`}
              onClick={() => {
                setDirty(true);
                setDraft((d) => ({ ...d, sources: [...d.sources, { key: newKey(), label: "", url: "" }] }));
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add source
            </button>
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <section className={card}>
            <div className="flex flex-col gap-2">
              {currentStatus === "published" ? (
                <>
                  <button type="button" disabled={pending} className={primaryButton} onClick={() => save("published")}>
                    {pending ? "Saving…" : "Update post"}
                  </button>
                  <button type="button" disabled={pending} className={secondaryButton} onClick={() => save("draft")}>
                    Unpublish (move to draft)
                  </button>
                </>
              ) : (
                <>
                  <button type="button" disabled={pending} className={primaryButton} onClick={() => save("published")}>
                    {pending ? "Saving…" : "Publish"}
                  </button>
                  <button type="button" disabled={pending} className={secondaryButton} onClick={() => save("draft")}>
                    Save draft
                  </button>
                </>
              )}
            </div>
          </section>

          <section className={`${card} space-y-4`}>
            <div>
              <span className={labelText}>Cover picture</span>
              <ImagePicker
                label="Cover picture"
                value={draft.coverImage}
                onChange={(src) => set("coverImage", src)}
                media={media}
                onUploaded={addUploaded}
              />
              <label className="mt-2 block">
                <span className="text-xs text-ink-muted">Picture description (for Google and screen readers)</span>
                <input value={draft.coverAlt} onChange={(e) => set("coverAlt", e.target.value)} className={inputClass} />
              </label>
            </div>

            <label className="block">
              <span className={labelText}>Web address</span>
              <div className="mt-1 flex items-center rounded-md border border-border bg-canvas pl-3 text-sm text-ink-muted focus-within:border-terracotta">
                /guides/
                <input
                  value={draft.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", e.target.value.toLowerCase());
                  }}
                  className="w-full bg-transparent py-2 pr-3 text-ink focus:outline-none"
                  aria-label="Web address"
                />
              </div>
              {!isNew && draft.slug !== article.slug && (
                <p className="mt-1 text-xs text-amber-800">
                  Changing the address breaks links people already shared to the old one.
                </p>
              )}
            </label>

            <label className="block">
              <span className={labelText}>Section of the site (Level 0)</span>
              <select value={draft.category} onChange={(e) => selectCategory(e.target.value as CategorySlug)} className={inputClass}>
                {categories.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            <div className="space-y-3 rounded-lg border border-border bg-canvas/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-terracotta">
                  Parent Group (Level 1)
                </span>
                <span className="shrink-0 rounded bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink">
                  Group
                </span>
              </div>
              <select
                aria-label="Parent Group (Level 1)"
                value={currentGroup.slug}
                onChange={(e) => selectGroup(e.target.value)}
                className={`${inputClass} mt-0`}
              >
                {currentPillar.groups.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Child Node (Level 2)
                </span>
                <span className="shrink-0 rounded bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink">
                  Children
                </span>
              </div>
              <select
                aria-label="Primary Child Node (Level 2)"
                value={currentChild.slug}
                onChange={(e) => selectChild(e.target.value)}
                className={`${inputClass} mt-0`}
              >
                {currentGroup.children.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div>
                <p className="text-[11px] font-medium text-ink-muted">
                  Additional Child Nodes in {currentGroup.label} (optional)
                </p>
                <div className="mt-1.5 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                  {currentGroup.children
                    .filter((c) => c.slug !== currentChild.slug)
                    .map((c) => {
                      const active = draft.secondaryChildNodes.includes(c.slug);
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleSecondaryChild(c.slug)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                            active
                              ? "border-evergreen bg-evergreen font-medium text-evergreen-ink"
                              : "border-border bg-surface text-ink hover:border-terracotta"
                          }`}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                </div>
              </div>

              <p className="border-t border-border pt-2 text-[11px] text-ink-muted">
                Path: <strong className="text-ink">{currentPillar.label}</strong> &rsaquo;{" "}
                <strong className="text-terracotta">{currentGroup.label}</strong> &rsaquo;{" "}
                <strong className="text-ink">{currentChild.label}</strong>
              </p>
            </div>
            <label className="block">
              <span className={labelText}>Destination</span>
              <select value={draft.destination} onChange={(e) => set("destination", e.target.value as DestinationSlug)} className={inputClass}>
                {destinations.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelText}>Season</span>
              <select value={draft.season} onChange={(e) => set("season", e.target.value as Season)} className={inputClass}>
                {seasons.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelText}>Label above the title</span>
              <input value={draft.kicker} onChange={(e) => set("kicker", e.target.value)} className={inputClass} placeholder="e.g. Itinerary" maxLength={60} />
            </label>
            <label className="block">
              <span className={labelText}>Publish date</span>
              <input type="date" value={draft.publishedAt} onChange={(e) => set("publishedAt", e.target.value)} className={inputClass} />
            </label>
            <label className="block">
              <span className={labelText}>Byline</span>
              <input value={draft.byline} onChange={(e) => set("byline", e.target.value)} className={inputClass} maxLength={80} />
            </label>
            <label className="block">
              <span className={labelText}>Tags</span>
              <input value={draft.tags} onChange={(e) => set("tags", e.target.value)} className={inputClass} placeholder="banff, hiking, winter" />
              <span className={helpText}>Separate with commas. Used for search and related posts.</span>
            </label>
          </section>

          <section className={`${card} space-y-3`}>
            <h2 className="font-sans text-sm font-semibold text-ink">Home page</h2>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" checked={draft.featured} onChange={(e) => set("featured", e.target.checked)} className="mt-1" />
              Show in &quot;Reader Favorites&quot;
            </label>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" checked={draft.leadStory} onChange={(e) => set("leadStory", e.target.checked)} className="mt-1" />
              Make this the big lead story (replaces the current one)
            </label>
          </section>

          {offers.length > 0 && (
            <section className={`${card} space-y-3`}>
              <h2 className="font-sans text-sm font-semibold text-ink">Partner boxes in this post</h2>
              {offers.map((o) => (
                <label key={o.value} className="flex items-start gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.offerIds.includes(o.value)}
                    onChange={(e) =>
                      set(
                        "offerIds",
                        e.target.checked
                          ? [...draft.offerIds, o.value]
                          : draft.offerIds.filter((id) => id !== o.value),
                      )
                    }
                  />
                  {o.label}
                </label>
              ))}
            </section>
          )}
        </aside>
      </form>
    </div>
  );
}
