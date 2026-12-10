import { useCallback, useState } from "react";

export type CopyStatus = "idle" | "copied" | "failed";

/** Copies `url` to the clipboard; `status` drives the inline feedback. */
export function useCopyAddress(url: string): { status: CopyStatus; copy: () => Promise<void> } {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }, [url]);
  return { status, copy };
}

/** A public URL as shown to people: no scheme, no trailing slash. */
export function displayAddress(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}
