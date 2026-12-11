import { SettingsForm } from "@/components/admin/SettingsForm";
import { requireAdminPage } from "@/lib/admin/auth";
import { listMedia } from "@/lib/admin/media";
import { getSettings } from "@/lib/content-store";

export default async function AdminSettingsPage() {
  await requireAdminPage();
  const [settings, media] = await Promise.all([getSettings(), listMedia()]);
  return (
    <div>
      <h1 className="font-editorial text-4xl text-ink">Site settings</h1>
      <p className="mt-1 text-sm text-ink-muted">
        The site name, the home page banner and the footer. Changes show on the website right after
        you save.
      </p>
      <SettingsForm settings={settings} media={media} />
    </div>
  );
}
