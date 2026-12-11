"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { ImagePlus, Upload, X } from "lucide-react";
import { uploadImageAction } from "@/app/admin/actions";
import { secondaryButton } from "@/components/admin/styles";
import type { MediaItem } from "@/lib/admin/media";

/** Shows the chosen picture and opens the picture library to change it or upload a new one. */
export function ImagePicker({
  value,
  onChange,
  media,
  onUploaded,
  label,
  allowEmpty = false,
}: {
  value: string;
  onChange: (src: string) => void;
  media: MediaItem[];
  onUploaded: (item: MediaItem) => void;
  label: string;
  allowEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded border border-border bg-surface-muted">
          {value ? (
            <Image src={value} alt="" fill sizes="128px" className="object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-xs text-ink-muted">No picture</span>
          )}
        </div>
        <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {value ? "Change picture" : "Choose picture"}
        </button>
        {allowEmpty && value && (
          <button type="button" className={secondaryButton} onClick={() => onChange("")}>
            Remove
          </button>
        )}
      </div>
      {open && (
        <MediaDialog
          title={label}
          media={media}
          onUploaded={onUploaded}
          onClose={() => setOpen(false)}
          onPick={(src) => {
            onChange(src);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function MediaDialog({
  title,
  media,
  onPick,
  onClose,
  onUploaded,
}: {
  title: string;
  media: MediaItem[];
  onPick: (src: string) => void;
  onClose: () => void;
  onUploaded: (item: MediaItem) => void;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function upload(file: File) {
    setError("");
    const form = new FormData();
    form.set("file", file);
    startTransition(async () => {
      const result = await uploadImageAction(form);
      if (result.ok && result.src) {
        const item = { src: result.src, name: result.src.split("/").pop() ?? "", builtIn: false };
        onUploaded(item);
        onPick(item.src);
      } else if (!result.ok) {
        setError(result.error);
      }
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-sans font-semibold text-ink">{title}</h2>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="rounded p-2 hover:bg-surface-muted">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="border-b border-border px-4 py-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = "";
            }}
          />
          <button type="button" disabled={pending} className={secondaryButton} onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            {pending ? "Uploading…" : "Upload from computer"}
          </button>
          <span className="ml-3 text-xs text-ink-muted">JPG, PNG, WebP, AVIF or GIF, up to 8 MB</span>
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
        <ul className="grid grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-4">
          {media.map((m) => (
            <li key={m.src}>
              <button
                type="button"
                onClick={() => onPick(m.src)}
                className="group block w-full text-left"
                title={m.name}
              >
                <span className="relative block aspect-[16/10] overflow-hidden rounded border border-border bg-surface-muted group-hover:border-terracotta">
                  <Image src={m.src} alt="" fill sizes="180px" className="object-cover" />
                </span>
                <span className="mt-1 block truncate text-xs text-ink-muted">
                  {m.builtIn ? "" : "Uploaded · "}
                  {m.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
