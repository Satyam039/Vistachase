import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/ArticleView";
import { requireAdminPage } from "@/lib/admin/auth";
import { relatedArticles } from "@/lib/article-queries";
import { getArticle, getPublishedArticles, getSettings } from "@/lib/content-store";

export default async function PreviewPostPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage();
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();
  const [published, settings] = await Promise.all([getPublishedArticles(), getSettings()]);
  return (
    <div className="-mx-4 -my-6 sm:-mx-6 sm:-my-8">
      <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
        Preview{article.status === "draft" ? " of a draft: visitors cannot see this post yet." : "."}{" "}
        <Link href={`/admin/posts/${article.slug}/edit`} className="font-semibold underline">
          Back to editing
        </Link>
      </p>
      <ArticleView
        article={article}
        related={relatedArticles(published, article, 3)}
        publisherName={settings.siteName}
      />
    </div>
  );
}
