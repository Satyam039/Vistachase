import { notFound } from "next/navigation";
import { PostEditor } from "@/components/admin/PostEditor";
import { requireAdminPage } from "@/lib/admin/auth";
import { editorOptions } from "@/lib/admin/editor-options";
import { listMedia } from "@/lib/admin/media";
import { today } from "@/lib/admin/validate";
import { getArticle, getTaxonomy } from "@/lib/content-store";

export default async function EditPostPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage();
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();
  return (
    <PostEditor
      key={article.slug}
      article={article}
      today={today()}
      media={await listMedia()}
      {...editorOptions()}
      taxonomy={await getTaxonomy()}
    />
  );
}
