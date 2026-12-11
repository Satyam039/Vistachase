import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { requireAdminPage } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";

export default async function AdminMediaPage() {
  await requireAdminPage();
  return (
    <div>
      <h1 className="font-editorial text-4xl text-ink">Pictures</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Upload pictures here, or straight from a post. Built-in pictures come with the website and
        can&apos;t be deleted.
      </p>
      <MediaLibrary media={await listMedia()} />
    </div>
  );
}
