import { useCallback, useEffect, useRef, useState } from "react";
import { getSDK } from "../../../sdk";
import type { PluginSaveState } from "../../../sdk";
import { ApiError, MESSAGES, type MediaKind, type SceneAutosaveAdapter } from "../domain";

/** "now" for drag ends, seat changes and undo; "debounced" for arrows, sliders and fields. */
export type SaveTiming = "now" | "debounced";

export type SaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

const DEBOUNCE_MS = 600;

/** An upload or a DELETE, handed to `onMedia` with its response. */
export type MediaOp<C extends string> = { kind: "upload"; media: MediaKind; file: File } | { kind: "clear"; slot: C };

type Op<C extends string> = { kind: "put" } | MediaOp<C>;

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

interface Options<V, R, C extends string> {
  /** The value as loaded. */
  initial: V;
  /** The first PUT's token. */
  token: string | null;
  /** The routes behind the queue (admin template or organizer scene); read when an op runs. */
  adapter: SceneAutosaveAdapter<V, R, C>;
  /** Receives an upload's or a DELETE's response. */
  onMedia: (result: R, op: MediaOp<C>) => void;
  /** Receives a PUT's response. */
  onSaved?: (result: R) => void;
}

/**
 * Saves the editor's changes one request at a time. A pending PUT always
 * sends the latest draft, uploads and DELETEs share the queue, and each
 * response's token (`adapter.tokenOf`) is the next PUT's.
 */
export function useSceneAutosave<V, R, C extends string>({ initial, token: initialToken, adapter, onMedia, onSaved }: Options<V, R, C>) {
  const [state, setState] = useState<{ status: SaveStatus; message: string | null }>({ status: "idle", message: null });
  const statusRef = useRef<SaveStatus>("idle");
  const token = useRef(initialToken);
  const draft = useRef(initial);
  const queue = useRef<Op<C>[]>([]);
  const busy = useRef(false);
  const halted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMediaRef = useRef(onMedia);
  const onSavedRef = useRef(onSaved);
  const adapterRef = useRef(adapter);

  useEffect(() => {
    onMediaRef.current = onMedia;
    onSavedRef.current = onSaved;
    adapterRef.current = adapter;
  }, [onMedia, onSaved, adapter]);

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

  const run = useCallback((op: Op<C>): Promise<R> => {
    const routes = adapterRef.current;
    if (op.kind === "put") return routes.save(draft.current, token.current);
    if (op.kind === "upload") return routes.upload(op.media, op.file);
    return routes.clear(op.slot);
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
      token.current = adapterRef.current.tokenOf(saved);
      if (op.kind === "put") {
        onSavedRef.current?.(saved);
      } else {
        // A new background resets the fit; keep the next PUT from restoring it.
        draft.current = adapterRef.current.afterMedia(draft.current, saved);
        onMediaRef.current(saved, op);
      }
    } catch (error) {
      busy.current = false;
      halted.current = true;
      if (error instanceof ApiError && error.status === 409 && op.kind === "put") {
        // Only the PUT carries the token: its 409 means someone else changed the scene.
        queue.current = [];
        report("conflict", error.message);
      } else {
        // An upload's or a DELETE's 409 (a duplicate image, storage off) fails the same way
        // again; drop that request, keep the queued changes for „Ponów”.
        const rejected = error instanceof ApiError && error.status === 409;
        if (!rejected) queue.current.unshift(op);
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
    (op: Op<C>) => {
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
    (next: V, timing: SaveTiming) => {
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
  const clear = useCallback((slot: C) => enqueue({ kind: "clear", slot }), [enqueue]);
  const retry = useCallback(() => {
    halted.current = false;
    // Nothing left after a dropped upload: everything else is saved.
    if (queue.current.length === 0 && timer.current === null) report("saved");
    else void pump();
  }, [pump, report]);

  // Leaving the editor sends a waiting change at once instead of dropping it.
  useEffect(
    () => () => {
      if (timer.current === null) return;
      cancelTimer();
      enqueue({ kind: "put" });
    },
    [enqueue],
  );

  return { ...state, save, upload, clear, retry };
}
