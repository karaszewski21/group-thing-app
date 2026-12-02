import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSDK } from "../../../sdk";
import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import { ApiError, MESSAGES, createOwnScene } from "../domain";

type State = { kind: "creating" } | { kind: "limit"; message: string } | { kind: "failed" };

/**
 * `/mine/new`: creates one draft of the caller's own scene and replaces the
 * route with its editor, `/mine/<id>`. The host page mirrors that route in its
 * address and keeps this frame, so the draft is created exactly once.
 */
export function OwnSceneNewPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: "creating" });
  // StrictMode runs the mount effect twice; the ref keeps it to one POST.
  const started = useRef(false);

  const create = useCallback(() => {
    setState({ kind: "creating" });
    getSDK().thisPlugin.saveState("saving");
    createOwnScene("Nowa scena", "BASIC", defaultLayout()).then(
      (scene) => navigate(`/mine/${encodeURIComponent(scene.id)}`, { replace: true }),
      (error: unknown) => {
        // No draft exists yet, so nothing is left unsaved either way.
        getSDK().thisPlugin.saveState("idle");
        if (error instanceof ApiError && error.status === 409) {
          // The scene limit: retrying cannot help.
          setState({ kind: "limit", message: error.message });
          return;
        }
        setState({ kind: "failed" });
      },
    );
  }, [navigate]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    create();
  }, [create]);

  return (
    <main className="page">
      {state.kind === "creating" && <p className="hint">Tworzenie sceny…</p>}
      {state.kind === "limit" && (
        <p role="alert" className="tc-error">
          {state.message}
        </p>
      )}
      {state.kind === "failed" && (
        <div role="alert" className="banner">
          <span>{MESSAGES.createFailed}</span>
          <button type="button" className="tc-ghost-button" onClick={create}>
            Spróbuj ponownie
          </button>
        </div>
      )}
    </main>
  );
}
