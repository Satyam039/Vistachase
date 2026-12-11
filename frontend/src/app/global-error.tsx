"use client";

// Last-resort error page for errors in the root layout itself (header, footer, the floating
// concierge), which app/error.tsx can't catch. Without it Next shows a blank page reading
// "Application error: a client-side exception has occurred". Old code from before a deploy
// reloads once on its own; anything else gets a plain page with a Reload button.

import { useEffect } from "react";
import { isStaleBuildError, reloadOnceForNewVersion } from "@/lib/staleBuild";

export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = isStaleBuildError(error);

  useEffect(() => {
    console.error(error);
    if (stale) reloadOnceForNewVersion();
  }, [error, stale]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", background: "#f6f6f4", color: "#0c1f21" }}>
        <main style={{ maxWidth: 560, margin: "0 auto", padding: "18vh 24px", textAlign: "center" }}>
          <h1 style={{ fontWeight: 300, fontSize: 32, margin: 0 }}>
            {stale ? "The website was just updated" : "Something went wrong"}
          </h1>
          <p role="alert" style={{ fontSize: 17, lineHeight: 1.6, color: "#475569", marginTop: 16 }}>
            {stale
              ? "Reload the page to get the new version."
              : "Please reload the page. If it keeps happening, call us on +1 825-734-9456."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ marginTop: 24, height: 48, padding: "0 28px", borderRadius: 999, border: 0, background: "#0c1f21", color: "#fff", fontSize: 16, cursor: "pointer" }}
          >
            Reload page
          </button>
        </main>
      </body>
    </html>
  );
}
