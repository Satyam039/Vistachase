"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  adminConfig,
  checkCredentials,
  clearLoginFailures,
  clientIp,
  createSessionToken,
  loginBlocked,
  recordLoginFailure,
  requestIsHttps,
  requireAdmin,
} from "@/lib/admin/auth";
import { deleteUpload, saveUpload } from "@/lib/admin/media";
import { ValidationError, parseArticle, parseSettings, parseTaxonomy } from "@/lib/admin/validate";
import {
  ContentError,
  deleteArticle,
  getAllArticles,
  getSettings,
  getTaxonomy,
  saveArticle,
  saveSettings,
  saveTaxonomy,
  setArticleStatus,
} from "@/lib/content-store";
import type { ArticleStatus } from "@/lib/types";

export type ActionResult = { ok: true; slug?: string; src?: string } | { ok: false; error: string };

/** After any change, rebuild every public page on its next visit. */
function refreshSite() {
  revalidatePath("/", "layout");
}

function failure(err: unknown): ActionResult {
  if (err instanceof ValidationError || err instanceof ContentError) {
    return { ok: false, error: err.message };
  }
  console.error("[admin]", err);
  return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
}

/* ---------- sign in / out ---------- */

export async function loginAction(
  _prev: { error?: string; email?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string; email?: string }> {
  if (!adminConfig()) {
    return { error: "Admin login is not set up on the server yet (see blog/ADMIN.md)." };
  }
  const ip = await clientIp();
  if (loginBlocked(ip)) {
    return {
      error: "Too many wrong attempts. Please wait 15 minutes and try again.",
      email: String(formData.get("email") ?? "").slice(0, 200),
    };
  }
  const email = String(formData.get("email") ?? "").slice(0, 200);
  const password = String(formData.get("password") ?? "").slice(0, 500);
  if (!checkCredentials(email, password)) {
    recordLoginFailure(ip);
    return { error: "Email or password is wrong.", email };
  }
  clearLoginFailures(ip);
  const { token, maxAge } = createSessionToken();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await requestIsHttps(),
    path: "/",
    maxAge,
  });
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/admin/login");
}

/* ---------- posts ---------- */

export async function savePostAction(input: unknown, originalSlug?: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const article = parseArticle(input, await getTaxonomy());
    await saveArticle(article, originalSlug);
    refreshSite();
    return { ok: true, slug: article.slug };
  } catch (err) {
    return failure(err);
  }
}

export async function setPostStatusAction(slug: string, status: ArticleStatus): Promise<ActionResult> {
  try {
    await requireAdmin();
    await setArticleStatus(slug, status === "published" ? "published" : "draft");
    refreshSite();
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

export async function deletePostAction(slug: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteArticle(slug);
    refreshSite();
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

/* ---------- pictures ---------- */

export async function uploadImageAction(formData: FormData): Promise<ActionResult> {
  try {
    await requireAdmin();
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, error: "Choose a picture first." };
    const src = await saveUpload(file);
    return { ok: true, src };
  } catch (err) {
    return failure(err);
  }
}

export async function deleteImageAction(name: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const src = `/uploads/${name}`;
    const [articles, settings] = await Promise.all([getAllArticles(), getSettings()]);
    const usedBy = articles.find(
      (a) => a.coverImage === src || a.sections.some((s) => s.image?.src === src),
    );
    if (usedBy) return { ok: false, error: `This picture is used in "${usedBy.title}". Remove it there first.` };
    if (settings.heroImage === src) {
      return { ok: false, error: "This picture is the home page picture. Change it in Settings first." };
    }
    await deleteUpload(name);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

/* ---------- site settings ---------- */

export async function saveSettingsAction(input: Record<string, unknown>): Promise<ActionResult> {
  try {
    await requireAdmin();
    await saveSettings(parseSettings(input));
    refreshSite();
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

/* ---------- site menu ---------- */

export async function saveMenuAction(input: unknown): Promise<ActionResult> {
  try {
    await requireAdmin();
    const [current, articles] = await Promise.all([getTaxonomy(), getAllArticles()]);
    await saveTaxonomy(parseTaxonomy(input, current, articles));
    refreshSite();
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}
