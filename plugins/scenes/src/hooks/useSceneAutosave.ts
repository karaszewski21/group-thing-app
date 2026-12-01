import { useCallback, useEffect, useRef, useState } from "react";
import { getSDK } from "../../../sdk";
import type { PluginSaveState } from "../../../sdk";
import { ApiError, MESSAGES, clearAvatar, updateTemplate, uploadMedia, type MediaKind, type SceneTemplate } from "../domain";

/** "now" for drag ends, seat changes and undo; "debounced" for arrows, sliders and fields. */
export type SaveTiming = "now" | "debounced";

export type SaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

const DEBOUNCE_MS = 600;

type Op = { kind: "put" } | { kind: "upload"; media: MediaKind; file: File } | { kind: "clear-avatar" };

const SDK_STATE: Record<SaveStatus, PluginSaveState> = {
  idle: "idle",
  saving: "saving",
  saved: "idle",
  error: "error",
  conflict: "error",
};

const STATUS_TEXT: Partial<Record<SaveStatus, string>> = {
  saving: "Zapisywanie…",
  saved: "Zapisano",
  error: MESSAGES.saveFailed,
};

interface Options {
  /** The template as loaded; its `updated_at` is the first token. */
  template: SceneTemplate;
  /** Receives an upload's or the avatar DELETE's response. */
  onMedia: (template: SceneTemplate) => void;
}

/**
 * Saves the editor's changes one request at a time. A pending PUT always
 * sends the latest draft, uploads and the avatar DELETE share the queue, and
 * each response's `updated_at` is the next token.
 */
export function useSceneAutosave({ template, onMedia }: Options) {
  const [state, setState] = useState<{ status: SaveStatus; message: string | null }>({ status: "idle", message: null });
  const statusRef = useRef<SaveStatus>("idle");
  const token = useRef(template.updated_at);
  const draft = useRef(template);
  const queue = useRef<Op[]>([]);
  const busy = useRef(false);
  const halted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMediaRef = useRef(onMedia);

  useEffect(() => {
    onMediaRef.current = onMedia;
  }, [onMedia]);

  // A fresh editor (e.g. after „Odśwież” on a conflict) clears the host's held "error".
  useEffect(() => {
    getSDK().thisPlugin.saveState("idle");
  }, []);

  const report = useCallback((status: SaveStatus, message: string | null = STATUS_TEXT[status] ?? null) => {
    setState({ status, message });
    if (statusRef.current === status) return;
    statusRef.current = status;
    getSDK().thisPlugin.saveState(SDK_STATE[status]);
  }, []);

  const run = useCallback((op: Op): Promise<SceneTemplate> => {
    const id = draft.current.id;
    if (op.kind === "put") return updateTemplate(draft.current, token.current);
    if (op.kind === "upload") return uploadMedia(id, op.media, op.file);
    return clearAvatar(id);
  }, []);

  const pump = useCallback(async () => {
    if (busy.current || halted.current) return;
    const op = queue.current.shift();
    if (!op) {
      if (timer.current === null && statusRef.current === "saving") report("saved");
      return;
    }
    busy.current = true;
    report("saving");
    try {
      const saved = await run(op);
      token.current = saved.updated_at;
      if (op.kind !== "put") {
        // A new background resets the fit; keep the next PUT from restoring it.
        draft.current = { ...draft.current, background_fit: saved.background_fit };
        onMediaRef.current(saved);
      }
    } catch (error) {
      busy.current = false;
      halted.current = true;
      if (error instanceof ApiError && error.status === 409) {
        queue.current = [];
        report("conflict", error.message);
      } else {
        queue.current.unshift(op);
        // A 400 names the rule the change broke; keep it next to the status.
        const detail = error instanceof ApiError && error.message !== MESSAGES.saveFailed ? error.message : null;
        report("error", detail ? `${MESSAGES.saveFailed}: ${detail}` : MESSAGES.saveFailed);
      }
      return;
    }
    busy.current = false;
    void pump();
  }, [report, run]);

  const enqueue = useCallback(
    (op: Op) => {
      if (statusRef.current === "conflict") return;
      if (op.kind !== "put" || !queue.current.some((queued) => queued.kind === "put")) queue.current.push(op);
      halted.current = false;
      void pump();
    },
    [pump],
  );

  const cancelTimer = () => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
  };

  const save = useCallback(
    (next: SceneTemplate, timing: SaveTiming) => {
      if (statusRef.current === "conflict") return;
      draft.current = next;
      cancelTimer();
      if (timing === "now") {
        enqueue({ kind: "put" });
        return;
      }
      report("saving");
      timer.current = setTimeout(() => {
        timer.current = null;
        enqueue({ kind: "put" });
      }, DEBOUNCE_MS);
    },
    [enqueue, report],
  );

  const upload = useCallback((media: MediaKind, file: File) => enqueue({ kind: "upload", media, file }), [enqueue]);
  const removeAvatar = useCallback(() => enqueue({ kind: "clear-avatar" }), [enqueue]);
  const retry = useCallback(() => {
    halted.current = false;
    void pump();
  }, [pump]);

  // Leaving the editor sends a waiting change at once instead of dropping it.
  useEffect(
    () => () => {
      if (timer.current === null) return;
      cancelTimer();
      enqueue({ kind: "put" });
    },
    [enqueue],
  );

  return { ...state, save, upload, clearAvatar: removeAvatar, retry };
}
