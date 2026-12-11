import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { uploadsDir } from "@/lib/content-store";
import { slugify } from "@/lib/admin/validate";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const UPLOAD_NAME_RE = /^[a-z0-9-]+\.(webp|jpg|png|avif|gif)$/;

export const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
  avif: "image/avif",
  gif: "image/gif",
};

export interface MediaItem {
  src: string;
  name: string;
  builtIn: boolean;
}

/** Works out the real file type from its first bytes; the browser's claim is not trusted. */
function sniff(bytes: Buffer): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (bytes.toString("ascii", 0, 3) === "GIF") return "gif";
  if (bytes.toString("ascii", 4, 8) === "ftyp" && /avi[fs]/.test(bytes.toString("ascii", 8, 12))) return "avif";
  return null;
}

export async function saveUpload(file: File): Promise<string> {
  if (file.size === 0) throw new Error("The file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Pictures can be at most 8 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = sniff(bytes);
  if (!ext) throw new Error("Only JPG, PNG, WebP, AVIF or GIF pictures can be uploaded.");
  const base = slugify(file.name.replace(/\.[^.]+$/, "")).slice(0, 60) || "image";
  const name = `${base}-${randomBytes(4).toString("hex")}.${ext}`;
  await fs.mkdir(uploadsDir(), { recursive: true });
  await fs.writeFile(path.join(uploadsDir(), name), bytes, { flag: "wx" });
  return `/uploads/${name}`;
}

export async function deleteUpload(name: string): Promise<void> {
  if (!UPLOAD_NAME_RE.test(name)) throw new Error("Unknown file.");
  await fs.unlink(path.join(uploadsDir(), name));
}

async function listDir(dir: string): Promise<{ name: string; mtimeMs: number }[]> {
  try {
    const names = await fs.readdir(dir);
    return Promise.all(
      names
        .filter((n) => /\.(webp|jpe?g|png|avif|gif)$/i.test(n))
        .map(async (name) => ({ name, mtimeMs: (await fs.stat(path.join(dir, name))).mtimeMs })),
    );
  } catch {
    return [];
  }
}

/** Uploaded pictures first (newest on top), then the site's built-in pictures. */
export async function listMedia(): Promise<MediaItem[]> {
  const [uploads, builtIn] = await Promise.all([
    listDir(uploadsDir()),
    listDir(path.join(process.cwd(), "public", "images")),
  ]);
  return [
    ...uploads
      .filter((f) => UPLOAD_NAME_RE.test(f.name))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .map((f) => ({ src: `/uploads/${f.name}`, name: f.name, builtIn: false })),
    ...builtIn
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({ src: `/images/${f.name}`, name: f.name, builtIn: true })),
  ];
}
