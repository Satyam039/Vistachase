import { PostEditor } from "@/components/admin/PostEditor";
import { requireAdminPage } from "@/lib/admin/auth";
import { editorOptions } from "@/lib/admin/editor-options";
import { listMedia } from "@/lib/admin/media";
import { today } from "@/lib/admin/validate";
import { getTaxonomy } from "@/lib/content-store";

export default async function NewPostPage() {
  await requireAdminPage();
  return <PostEditor today={today()} media={await listMedia()} {...editorOptions()} taxonomy={await getTaxonomy()} />;
}
