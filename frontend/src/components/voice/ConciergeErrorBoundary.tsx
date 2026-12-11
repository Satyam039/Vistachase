"use client";

// Keeps a concierge failure inside the chat panel. The concierge sits in the root layout, outside
// every error.tsx, so without this any error while opening it (most often: the site was redeployed
// while the tab was open, and the chat's code file from the old build no longer exists) replaced
// the whole page with Next's "Application error: a client-side exception has occurred".
//
// Old code from before a deploy: reload once, and reopen the concierge after the reload.
// Any other error: show a short message in the panel with "Try again" and "Reload page".

import { Component, type ReactNode } from "react";
import { isStaleBuildError, reloadOnceForNewVersion } from "@/lib/staleBuild";

export const REOPEN_CONCIERGE_KEY = "vc-reopen-concierge";

type Props = { children: ReactNode; onClose: () => void };
type State = { error: Error | null };

export function reloadAndReopenConcierge() {
  try {
    window.sessionStorage.setItem(REOPEN_CONCIERGE_KEY, "1");
  } catch {
    // Storage blocked: the page still reloads; the guest opens the chat again.
  }
  if (!reloadOnceForNewVersion()) window.location.reload();
}

export class ConciergeErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[concierge]", error);
    if (isStaleBuildError(error)) {
      try {
        window.sessionStorage.setItem(REOPEN_CONCIERGE_KEY, "1");
      } catch {
        // ignore
      }
      // Reloads unless it already did in the last 30 s; then the message below stays.
      reloadOnceForNewVersion();
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isStaleBuildError(error);
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center" role="alert">
        <p className="text-lg font-light text-obsidian-900">
          {stale ? "The website was just updated" : "The concierge couldn't open"}
        </p>
        <p className="text-sm text-obsidian-600">
          {stale
            ? "Reload the page to get the new version, and the concierge will open again."
            : "Please try again. If it keeps happening, reload the page or call us on +1 825-734-9456."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {!stale && (
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="inline-flex h-11 items-center rounded-full px-5 text-sm text-obsidian-900 ring-1 ring-obsidian-900/20 hover:bg-obsidian-50"
            >
              Try again
            </button>
          )}
          <button
            type="button"
            onClick={reloadAndReopenConcierge}
            className="inline-flex h-11 items-center rounded-full bg-obsidian-900 px-5 text-sm text-white hover:bg-obsidian-800"
          >
            Reload page
          </button>
          <button type="button" onClick={this.props.onClose} className="inline-flex h-11 items-center px-3 text-sm text-obsidian-600 underline underline-offset-4">
            Close
          </button>
        </div>
      </div>
    );
  }
}
