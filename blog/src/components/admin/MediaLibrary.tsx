"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Copy, Trash2, Upload } from "lucide-react";
import { deleteImageAction, uploadImageAction } from "@/app/admin/actions";
import { primaryButton } from "@/components/admin/styles";
import type { MediaItem } from "@/lib/admin/media";

export function MediaLibrary({ media }: { media: MediaItem[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function upload(files: FileList) {
    setMessage(null);
    startTransition(async () => {
      let done = 0;
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.set("file", file);
        const result = await uploadImageAction(form);
        if (!result.ok) {
          setMessage({ ok: false, text: `${file.name}: ${result.error}` });
          break;
        }
        done += 1;
      }
      if (done) setMessage({ ok: true, text: `${done} picture${done === 1 ? "" : "s"} uploaded.` });
      router.refresh();
    });
  }

  function remove(item: MediaItem) {
    setMessage(null);
    startTransition(async () => {
      const result = await deleteImageAction(item.name);
      setMessage(result.ok ? { ok: true, text: `${item.name} deleted.` } : { ok: false, text: result.error });
      router.refresh();
    });
  }

  return (
    <div className="mt-6">
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) upload(e.target.files);
          e.target.value = "";
        }}
      />
      <button type="button" disabled={pending} className={primaryButton} onClick={() => fileRef.current?.click()}>
        <Upload className="h-4 w-4" aria-hidden="true" />
        {pending ? "Working…" : "Upload pictures"}
      </button>
      <span className="ml-3 text-xs text-ink-muted">JPG, PNG, WebP, AVIF or GIF, up to 8 MB each</span>

      {message && (
        <p
          role="status"
          className={`mt-4 rounded-md px-3 py-2 text-sm ${
            message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </p>
      )}

      <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {media.map((m) => (
          <li key={m.src} className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="relative aspect-[16/10] bg-surface-muted">
              <Image src={m.src} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
            </div>
            <div className="flex items-center gap-1 p-2">
              <span className="min-w-0 flex-1 truncate text-xs text-ink-muted" title={m.name}>
                {m.builtIn ? "Built-in · " : ""}
                {m.name}
              </span>
              <button
                type="button"
                aria-label={`Copy address of ${m.name}`}
                title="Copy address"
                className="rounded p-1.5 text-ink-muted hover:bg-surface-muted"
                onClick={() => {
                  void navigator.clipboard?.writeText(`${window.location.origin}${m.src}`);
                  setMessage({ ok: true, text: "Address copied." });
                }}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </button>
              {!m.builtIn && (
                <button
                  type="button"
                  aria-label={`Delete ${m.name}`}
                  disabled={pending}
                  className="rounded p-1.5 text-red-700 hover:bg-red-50"
                  onClick={() => remove(m)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {media.length === 0 && <p className="mt-6 text-sm text-ink-muted">No pictures yet.</p>}
    </div>
  );
}
