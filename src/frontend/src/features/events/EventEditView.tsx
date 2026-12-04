import { useEffect, useRef, useState } from "react";
import { useAppNavigate, useAppParams } from "../../routing/navigation";
import { useAppData } from "../panel/appDataStore";
import { useEvent } from "../../hooks/useEvent";
import { eventPath, viewPath } from "../../routing/paths";
import { draftFromEvent, toCreateEventRequest } from "./eventDraft";
import { EventForm } from "./EventForm";
import { FormScreen } from "../../components/shared/FormScreen";

const TITLE = "Edytuj wydarzenie";

/** `/events/:eventId/edit`: the author changes the event's fields (the
 * banner stays as it is). The draft is seeded once per event and lives in
 * AppDataContext, so a trip to /places/new from the place picker keeps it;
 * after saving, back to the event page. */
export function EventEditView() {
  const { eventId = "" } = useAppParams();
  const navigate = useAppNavigate();
  const { eventEdit, setEventEdit } = useAppData();
  const { data: event, loading, isStale, update } = useEvent(eventId);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = event !== null && event.is_author;
  const eventHref = event ? eventPath(event.author_slug, event.id) : viewPath("meetings");
  const draft = eventEdit?.eventId === eventId ? eventEdit.draft : null;
  // Set on save: the cleared draft must not be re-seeded (from the event
  // refetched by the save) while the page is still mounted.
  const leaving = useRef(false);

  useEffect(() => {
    if (leaving.current || !editable || eventEdit?.eventId === eventId) return;
    setEventEdit({ eventId, draft: draftFromEvent(event) });
  }, [editable, event, eventEdit, eventId, setEventEdit]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      await update(toCreateEventRequest(draft));
    } catch (err) {
      setError(err instanceof Error ? err.message : null);
      setBusy(false);
      return;
    }
    leaving.current = true;
    setEventEdit(null);
    navigate(eventHref);
  }

  return (
    <FormScreen title={TITLE} backTo={eventHref} backLabel="Wróć do wydarzenia">
      {loading || isStale ? (
        <p className="text-[12.5px] text-ink-soft">Wczytywanie wydarzenia…</p>
      ) : !editable ? (
        <p className="rounded-[22px] border border-line bg-paper p-5 text-sm text-ink-soft">
          Nie znaleziono tego wydarzenia wśród Twoich wydarzeń.
        </p>
      ) : (
        draft && (
          <EventForm
            draft={draft}
            onDraftChange={(next) => setEventEdit({ eventId, draft: next })}
            savedStart={event.starts_at}
            placeIdPrefix="edit-event-place"
            submitLabel="Zapisz zmiany"
            showErrors={showErrors}
            onInvalidSubmit={() => setShowErrors(true)}
            busy={busy}
            error={error}
            onSubmit={() => void save()}
          />
        )
      )}
    </FormScreen>
  );
}
