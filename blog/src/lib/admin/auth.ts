import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

/**
 * One admin login, set on the server in blog/.env.local (never in git):
 *   BLOG_ADMIN_EMAIL=you@example.com
 *   BLOG_ADMIN_PASSWORD=a long password
 *   BLOG_SESSION_SECRET=at least 32 random characters
 * Changing the password or the secret signs everyone out.
 */

export const SESSION_COOKIE = "tb_admin";
const SESSION_HOURS = 12;

interface AdminConfig {
  email: string;
  password: string;
  secret: string;
}

export function adminConfig(): AdminConfig | null {
  const email = (process.env.BLOG_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.BLOG_ADMIN_PASSWORD ?? "";
  const secret = process.env.BLOG_SESSION_SECRET ?? "";
  if (!email || password.length < 10 || secret.length < 32) return null;
  return { email, password, secret };
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function sameText(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

function sign(config: AdminConfig, payload: string): string {
  // The password is part of the key, so a new password ends old sessions.
  return createHmac("sha256", `${config.secret}\0${config.password}`)
    .update(payload)
    .digest("base64url");
}

export function checkCredentials(email: string, password: string): boolean {
  const config = adminConfig();
  if (!config) return false;
  const emailOk = sameText(email.trim().toLowerCase(), config.email);
  const passwordOk = sameText(password, config.password);
  return emailOk && passwordOk;
}

export function createSessionToken(): { token: string; maxAge: number } {
  const config = adminConfig();
  if (!config) throw new Error("Admin login is not set up");
  const maxAge = SESSION_HOURS * 3600;
  const payload = `${Buffer.from(config.email).toString("base64url")}.${Math.floor(Date.now() / 1000) + maxAge}`;
  return { token: `${payload}.${sign(config, payload)}`, maxAge };
}

function verifyToken(token: string | undefined): string | null {
  const config = adminConfig();
  if (!config || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [emailPart, expPart, signature] = parts;
  const payload = `${emailPart}.${expPart}`;
  if (!sameText(signature, sign(config, payload))) return null;
  if (!/^\d+$/.test(expPart) || Number(expPart) * 1000 < Date.now()) return null;
  const email = Buffer.from(emailPart, "base64url").toString("utf8");
  return email === config.email ? email : null;
}

/** The signed-in admin's email, or null. */
export async function currentAdmin(): Promise<string | null> {
  const jar = await cookies();
  return verifyToken(jar.get(SESSION_COOKIE)?.value);
}

/** For admin pages: sends signed-out visitors to the login page. */
export async function requireAdminPage(): Promise<string> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

/** For server actions: refuses the call when not signed in. */
export async function requireAdmin(): Promise<string> {
  const admin = await currentAdmin();
  if (!admin) throw new Error("Not signed in");
  return admin;
}

/** The cookie is Secure when the site is reached over https (the blog is on plain http for now). */
export async function requestIsHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") || (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  return ip || "unknown";
}

/* Failed sign-ins: at most 8 per address in 15 minutes. */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const failures = new Map<string, number[]>();

export function loginBlocked(ip: string): boolean {
  const now = Date.now();
  const recent = (failures.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  failures.set(ip, recent);
  return recent.length >= MAX_FAILURES;
}

export function recordLoginFailure(ip: string): void {
  const list = failures.get(ip) ?? [];
  list.push(Date.now());
  failures.set(ip, list);
  if (failures.size > 5000) failures.clear();
}

export function clearLoginFailures(ip: string): void {
  failures.delete(ip);
}
