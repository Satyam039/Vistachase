import type {
  Article,
  CategorySlug,
  DestinationSlug,
  MenuPillar,
  Season,
  TaxonomyPillar,
} from "@/lib/types";

/** Pure helpers over a list of posts. Safe to use in client components. */

function byUpdatedDesc(a: Article, b: Article) {
  return b.updatedAt.localeCompare(a.updatedAt);
}

export function articleMatchesChild(article: Article, childSlug: string): boolean {
  if (article.childNode === childSlug) return true;
  return Boolean(article.secondaryChildNodes?.includes(childSlug));
}

export function articlesByCategory(articles: Article[], category: CategorySlug): Article[] {
  return articles.filter((article) => article.category === category).sort(byUpdatedDesc);
}

export function articlesByDestination(articles: Article[], destination: DestinationSlug): Article[] {
  return articles.filter((article) => article.destination === destination).sort(byUpdatedDesc);
}

export function filterArticles(
  articles: Article[],
  params: {
    q?: string;
    category?: CategorySlug | "all";
    group?: string | "all";
    childNode?: string | "all";
    destination?: DestinationSlug | "all";
    season?: Season | "all";
  },
): Article[] {
  const query = (params.q ?? "").trim().toLowerCase();
  return articles
    .filter((article) => {
      if (params.category && params.category !== "all" && article.category !== params.category) {
        return false;
      }
      if (params.group && params.group !== "all" && article.group !== params.group) {
        return false;
      }
      if (
        params.childNode &&
        params.childNode !== "all" &&
        !articleMatchesChild(article, params.childNode)
      ) {
        return false;
      }
      if (
        params.destination &&
        params.destination !== "all" &&
        article.destination !== params.destination
      ) {
        return false;
      }
      if (params.season && params.season !== "all" && article.season !== params.season) {
        return false;
      }
      if (query) {
        const haystack = [
          article.title,
          article.excerpt,
          article.kicker,
          article.destination,
          article.category,
          article.group ?? "",
          article.childNode ?? "",
          ...(article.secondaryChildNodes ?? []),
          ...article.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort(byUpdatedDesc);
}

export function relatedArticles(articles: Article[], article: Article, limit = 3): Article[] {
  const scored = articles
    .filter((candidate) => candidate.slug !== article.slug)
    .map((candidate) => {
      let score = 0;
      if (article.childNode && candidate.childNode === article.childNode) score += 4;
      if (article.group && candidate.group === article.group) score += 3;
      if (candidate.destination === article.destination) score += 2;
      if (candidate.category === article.category) score += 2;
      if (candidate.season === article.season) score += 1;
      score += candidate.tags.filter((t) => article.tags.includes(t)).length;
      return { candidate, score };
    });
  return scored
    .sort((a, b) => b.score - a.score || byUpdatedDesc(a.candidate, b.candidate))
    .slice(0, limit)
    .map((x) => x.candidate);
}

/** Drops the long body so lists sent to the browser stay small. */
export function toCardArticle(article: Article): Article {
  return { ...article, sections: [], sources: [] };
}

/**
 * The site menu: only pillars, groups and children that have at least one published post,
 * in the admin's order, minus anything the admin marked hidden. Pass published posts only.
 */
export function buildMenu(tree: TaxonomyPillar[], published: Article[]): MenuPillar[] {
  return tree
    .map((pillar) => {
      const inPillar = published.filter((a) => a.category === pillar.slug);
      const groups = pillar.groups
        .filter((group) => !group.hidden)
        .map((group) => {
          const inGroup = inPillar.filter((a) => a.group === group.slug);
          const groupHref = `/topics/${pillar.slug}/${group.slug}`;
          const children = group.children
            .filter((child) => !child.hidden)
            .map((child) => ({
              slug: child.slug,
              label: child.label,
              href: `${groupHref}?child=${encodeURIComponent(child.slug)}`,
              count: inGroup.filter((a) => articleMatchesChild(a, child.slug)).length,
            }))
            .filter((child) => child.count > 0);
          return {
            slug: group.slug,
            label: group.label,
            href: groupHref,
            count: inGroup.length,
            children,
          };
        })
        .filter((group) => group.count > 0);
      return {
        slug: pillar.slug,
        label: pillar.label,
        href: pillar.href,
        count: inPillar.length,
        groups,
      };
    })
    .filter((pillar) => pillar.count > 0);
}

/**
 * The tree as visitors see it: same rule as the menu (only groups and items with published
 * posts, minus hidden ones). Admin screens use the full tree instead.
 */
export function publicTaxonomy(tree: TaxonomyPillar[], published: Article[]): TaxonomyPillar[] {
  return tree.map((pillar) => {
    const inPillar = published.filter((a) => a.category === pillar.slug);
    return {
      ...pillar,
      groups: pillar.groups
        .filter((group) => !group.hidden)
        .map((group) => {
          const inGroup = inPillar.filter((a) => a.group === group.slug);
          return {
            ...group,
            count: inGroup.length,
            children: group.children.filter(
              (child) => !child.hidden && inGroup.some((a) => articleMatchesChild(a, child.slug)),
            ),
          };
        })
        .filter((group) => group.count > 0)
        .map(({ count: _count, ...group }) => group),
    };
  });
}
