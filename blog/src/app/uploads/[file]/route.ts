import { promises as fs } from "node:fs";
import path from "node:path";
import { CONTENT_TYPES, UPLOAD_NAME_RE } from "@/lib/admin/media";
import { uploadsDir } from "@/lib/content-store";

/** Serves pictures uploaded in the admin panel. Names are random and never reused. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!UPLOAD_NAME_RE.test(file)) return new Response("Not found", { status: 404 });
  try {
    const bytes = await fs.readFile(path.join(uploadsDir(), file));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": CONTENT_TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
