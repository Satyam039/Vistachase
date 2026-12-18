import { MenuEditor, type PostCounts } from "@/components/admin/MenuEditor";
import { requireAdminPage } from "@/lib/admin/auth";
import { articleMatchesChild } from "@/lib/article-queries";
import { getAllArticles, getTaxonomy, isPublished } from "@/lib/content-store";

export default async function AdminMenuPage() {
  await requireAdminPage();
  const [taxonomy, articles] = await Promise.all([getTaxonomy(), getAllArticles()]);

  const counts: PostCounts = {};
  for (const pillar of taxonomy) {
    for (const group of pillar.groups) {
      const inGroup = articles.filter((a) => a.category === pillar.slug && a.group === group.slug);
      const tally = (list: typeof articles) => ({
        published: list.filter(isPublished).length,
        total: list.length,
      });
      counts[`${pillar.slug}/${group.slug}`] = tally(inGroup);
      for (const child of group.children) {
        counts[`${pillar.slug}/${group.slug}/${child.slug}`] = tally(
          inGroup.filter((a) => articleMatchesChild(a, child.slug)),
        );
      }
    }
  }

  return (
    <div>
      <h1 className="font-editorial text-4xl text-ink">Menu</h1>
      <p className="mt-1 max-w-3xl text-sm text-ink-muted">
        This is the site menu. A group or item shows on the website only when it has at least one
        published post, so the menu grows as you publish. Rename, add, reorder or hide anything
        here. To put a post under an item, choose its Section, Parent Group and Child Node in the post editor.
      </p>
      <MenuEditor taxonomy={taxonomy} counts={counts} />
    </div>
  );
}
