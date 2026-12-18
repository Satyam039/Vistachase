import Link from "next/link";
import { Plus } from "lucide-react";
import { PostsTable } from "@/components/admin/PostsTable";
import { primaryButton } from "@/components/admin/styles";
import { requireAdminPage } from "@/lib/admin/auth";
import { toCardArticle } from "@/lib/article-queries";
import { getAllArticles, getTaxonomy } from "@/lib/content-store";

export default async function AdminPostsPage() {
  await requireAdminPage();
  const articles = (await getAllArticles()).map(toCardArticle);
  const published = articles.filter((a) => a.status !== "draft").length;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-4xl text-ink">Posts</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {published} published · {articles.length - published} draft
          </p>
        </div>
        <Link href="/admin/posts/new" className={primaryButton}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New post
        </Link>
      </div>
      <PostsTable articles={articles} taxonomy={await getTaxonomy()} />
    </div>
  );
}
