import type { Article, CategorySlug, DestinationSlug, Season } from "@/lib/types";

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
