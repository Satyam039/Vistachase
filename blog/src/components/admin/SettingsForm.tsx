"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSettingsAction } from "@/app/admin/actions";
import { ImagePicker } from "@/components/admin/ImagePicker";
import { card, helpText, inputClass, labelText, primaryButton } from "@/components/admin/styles";
import type { MediaItem } from "@/lib/admin/media";
import type { SiteSettings } from "@/lib/types";

type TextKey = Exclude<keyof SiteSettings, "heroImage">;

const GROUPS: { title: string; fields: { key: TextKey; label: string; help?: string; long?: boolean }[] }[] = [
  {
    title: "Name",
    fields: [
      { key: "siteName", label: "Site name", help: "Shown in the header, footer and browser tab." },
      { key: "tagline", label: "Tagline", help: "Small line under the name in the header." },
      { key: "metaDescription", label: "Search engine description", help: "What Google shows under the home page link.", long: true },
    ],
  },
  {
    title: "Home page banner",
    fields: [
      { key: "heroEyebrow", label: "Small line above the headline" },
      { key: "heroTitle", label: "Headline" },
      { key: "heroSubtitle", label: "Sub-headline", long: true },
      { key: "heroImageAlt", label: "Picture description" },
    ],
  },
  {
    title: "Footer",
    fields: [{ key: "footerAbout", label: "About text", long: true }],
  },
];

export function SettingsForm({ settings, media: initialMedia }: { settings: SiteSettings; media: MediaItem[] }) {
  const router = useRouter();
  const [values, setValues] = useState(settings);
  const [media, setMedia] = useState(initialMedia);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-6 max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        startTransition(async () => {
          const result = await saveSettingsAction({ ...values });
          setMessage(result.ok ? { ok: true, text: "Saved. The website is updated." } : { ok: false, text: result.error });
          if (result.ok) router.refresh();
        });
      }}
    >
      {GROUPS.map((group) => (
        <section key={group.title} className={`${card} space-y-4`}>
          <h2 className="font-sans text-base font-semibold text-ink">{group.title}</h2>
          {group.title === "Home page banner" && (
            <div>
              <span className={labelText}>Banner picture</span>
              <ImagePicker
                label="Home page banner picture"
                value={values.heroImage}
                onChange={(src) => setValues((v) => ({ ...v, heroImage: src }))}
                media={media}
                onUploaded={(item) => setMedia((m) => [item, ...m])}
              />
            </div>
          )}
          {group.fields.map((f) => (
            <label key={f.key} className="block">
              <span className={labelText}>{f.label}</span>
              {f.long ? (
                <textarea
                  rows={3}
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={inputClass}
                />
              ) : (
                <input
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={inputClass}
                />
              )}
              {f.help && <span className={helpText}>{f.help}</span>}
            </label>
          ))}
        </section>
      ))}

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`rounded-md px-3 py-2 text-sm ${
            message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"
          }`}
        >
          {message.text}
        </p>
      )}
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}
