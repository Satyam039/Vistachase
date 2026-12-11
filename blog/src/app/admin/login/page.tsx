import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/LoginForm";
import { adminConfig, currentAdmin } from "@/lib/admin/auth";
import { getSettings } from "@/lib/content-store";

export default async function AdminLoginPage() {
  if (await currentAdmin()) redirect("/admin");
  const settings = await getSettings();
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">Admin</p>
        <h1 className="font-editorial mt-1 text-3xl text-ink">{settings.siteName}</h1>
        <p className="mt-2 text-sm text-ink-muted">Sign in to write and manage posts.</p>
        {adminConfig() ? (
          <LoginForm />
        ) : (
          <p className="mt-6 rounded-md border border-border bg-surface-muted p-3 text-sm text-ink">
            Admin login is not set up on this server yet. Add BLOG_ADMIN_EMAIL, BLOG_ADMIN_PASSWORD
            and BLOG_SESSION_SECRET to <code>blog/.env.local</code> and restart the blog (see
            blog/ADMIN.md).
          </p>
        )}
      </div>
    </div>
  );
}
