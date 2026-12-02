import { Box, Button, Heading, Input, Text } from "@chakra-ui/react";
import { useRef, useState, type ReactNode } from "react";
import type { MeetingAvatarResponse } from "../../api/scenes";
import type { AppSettingsResponse, AppSettingsUpdateRequest } from "../../api/settings";
import { PrimaryButton } from "../../components/shared/PrimaryButton";
import { useAppSettings } from "../../hooks/useAppSettings";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { FittedImage, SceneAvatar } from "../scenes/SceneAvatar";
import { parseMaxFeaturedItems, parseMaxUserScenes } from "./settingsForm";

const FIELD_ID = "settings-max-featured-items";
const HELP_ID = `${FIELD_ID}-help`;
const ERROR_ID = `${FIELD_ID}-error`;
const SCENES_FIELD_ID = "settings-max-user-scenes";
const SCENES_HELP_ID = `${SCENES_FIELD_ID}-help`;
const SCENES_ERROR_ID = `${SCENES_FIELD_ID}-error`;
const SCENE_FIELD_ID = "settings-default-scene";
const SCENE_LEGEND_ID = `${SCENE_FIELD_ID}-legend`;
const SCENE_HELP_ID = `${SCENE_FIELD_ID}-help`;
const SCENE_NOTE_ID = `${SCENE_FIELD_ID}-note`;
const AVATAR_HEADING_ID = "settings-meeting-avatar-heading";
const AVATAR_HELP_ID = "settings-meeting-avatar-help";
const AVATAR_ERROR_ID = "settings-meeting-avatar-error";

// Mirrors the backend's upload rules (`app/storage/images.py`).
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const AVATAR_MAX_BYTES = 15 * 1024 * 1024;
const AVATAR_FILE_ERROR = "Plik musi być obrazem JPG, PNG lub WebP do 15 MB.";

const fieldsetProps = {
  border: "1px solid",
  borderColor: "#E2E8F0",
  borderRadius: "10px",
  px: "20px",
  pt: "8px",
  pb: "16px",
  mb: "20px",
} as const;
const labelStyle = { fontSize: "14px", fontWeight: 600, color: "#334155", display: "block", marginBottom: "6px" };
const selectStyle = {
  border: "1px solid #CBD5E1",
  borderRadius: "8px",
  padding: "8px 10px",
  fontSize: "14px",
  minWidth: "260px",
  maxWidth: "100%",
  background: "#fff",
};

/** `/admin/settings`: the general app settings. Gated on `ADMIN` by the backend. */
export function SettingsPage() {
  const { data, loading, error, update, uploadMeetingAvatar, deleteMeetingAvatar } = useAppSettings();
  const [saved, setSaved] = useState(false);
  // The token of this admin's own last avatar write, so it never reads as a foreign change.
  const [ownAvatarAt, setOwnAvatarAt] = useState<string | null>(null);

  async function handleSave(request: AppSettingsUpdateRequest) {
    await update(request);
    setSaved(true);
  }

  async function ownAvatarWrite(write: () => Promise<AppSettingsResponse>) {
    const written = await write();
    setOwnAvatarAt(written.updated_at);
    return written;
  }

  return (
    <Box maxW="800px">
      <Heading as="h1" fontSize="24px" fontWeight="700" color="#0F172A" mb="4px">
        Ustawienia
      </Heading>
      <Text fontSize="14px" color="#64748B" mb="20px">
        Ogólne ustawienia aplikacji
      </Text>
      {error ? (
        <Text color="red.500">Błąd: {error}</Text>
      ) : loading || data === null ? (
        <Text>Ładowanie…</Text>
      ) : (
        <SettingsEditor
          settings={data}
          ownAvatarAt={ownAvatarAt}
          saved={saved}
          onEdit={() => setSaved(false)}
          onSave={handleSave}
          avatarBlock={
            <MeetingAvatarBox
              avatar={data.meeting_avatar}
              onUpload={(file) => ownAvatarWrite(() => uploadMeetingAvatar(file))}
              onDelete={() => ownAvatarWrite(deleteMeetingAvatar)}
            />
          }
        />
      )}
    </Box>
  );
}

interface SettingsDraft {
  raw: string;
  sceneId: string | null;
  scenesRaw: string;
}

function seedDraft(settings: AppSettingsResponse): SettingsDraft {
  return {
    raw: String(settings.max_featured_items),
    sceneId: settings.default_scene_template_id,
    scenesRaw: String(settings.max_user_scenes),
  };
}

function SettingsEditor({
  settings,
  ownAvatarAt,
  saved,
  onEdit,
  onSave,
  avatarBlock,
}: {
  settings: AppSettingsResponse;
  ownAvatarAt: string | null;
  saved: boolean;
  onEdit: () => void;
  onSave: (request: AppSettingsUpdateRequest) => Promise<void>;
  /** The meeting-avatar block, which saves on its own; it sits between the default scene and the scene limit. */
  avatarBlock: ReactNode;
}) {
  const { data: scenes } = useSceneTemplates();
  const [draft, setDraft] = useState(() => seedDraft(settings));
  const [dirty, setDirty] = useState(false);
  // The token the draft was based on; a save with it turns a foreign change into the server's 409.
  const [seededAt, setSeededAt] = useState(settings.updated_at);
  const [appliedOwnAvatarAt, setAppliedOwnAvatarAt] = useState(ownAvatarAt);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { value, error } = parseMaxFeaturedItems(draft.raw);
  const { value: scenesValue, error: scenesError } = parseMaxUserScenes(draft.scenesRaw);

  // A new stored version (an own save, an avatar write) re-seeds the form
  // only while nothing is being edited, so an unsaved draft survives it.
  if (!dirty && settings.updated_at !== seededAt) {
    setSeededAt(settings.updated_at);
    setDraft(seedDraft(settings));
  }

  // The admin's own avatar write moves the token on without touching the draft.
  if (ownAvatarAt !== appliedOwnAvatarAt) {
    setAppliedOwnAvatarAt(ownAvatarAt);
    if (ownAvatarAt !== null) setSeededAt(ownAvatarAt);
  }

  function edit(change: Partial<SettingsDraft>) {
    setDraft((prev) => ({ ...prev, ...change }));
    setDirty(true);
    setSaveError(null);
    onEdit();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (value === null || scenesValue === null) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        max_featured_items: value,
        default_scene_template_id: draft.sceneId,
        max_user_scenes: scenesValue,
        updated_at: seededAt,
      });
      setDirty(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const pickedScene = scenes.templates.find((t) => t.id === draft.sceneId) ?? null;

  return (
    <Box
      as="form"
      onSubmit={handleSubmit}
      bg="white"
      border="1px solid"
      borderColor="#E2E8F0"
      borderRadius="12px"
      p={{ base: "18px", md: "32px" }}
      mb="16px"
    >
      <Box as="fieldset" {...fieldsetProps}>
        <Box as="legend" fontWeight="700" fontSize="15px" color="#0F172A" px="6px">
          Wyróżnione rzeczy
        </Box>
        <label htmlFor={FIELD_ID} style={labelStyle}>
          Limit wyróżnionych rzeczy
        </label>
        <Input
          id={FIELD_ID}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxW="140px"
          value={draft.raw}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${HELP_ID} ${ERROR_ID}` : HELP_ID}
          onChange={(e) => edit({ raw: e.target.value })}
        />
        <Text id={HELP_ID} fontSize="12.5px" color="#64748B" mt="6px">
          Ile rzeczy jeden użytkownik może wyróżnić naraz (0–20). 0 = wyróżnianie wyłączone. Po zmniejszeniu limitu
          istniejące wyróżnienia zostają.
        </Text>
        {error && (
          <Text id={ERROR_ID} role="alert" fontSize="13px" fontWeight="600" color="#B23B3B" mt="6px">
            {error}
          </Text>
        )}
      </Box>

      <Box as="fieldset" {...fieldsetProps}>
        <Box as="legend" id={SCENE_LEGEND_ID} fontWeight="700" fontSize="15px" color="#0F172A" px="6px">
          Domyślna scena
        </Box>
        <Text id={SCENE_HELP_ID} fontSize="12.5px" color="#64748B" mb="12px">
          Pokazuje się w grupach i terminach, które nie mają własnej sceny. Domyślną sceną może być tylko scena systemowa.
        </Text>
        <Box display="flex" flexWrap="wrap" gap="18px" alignItems="flex-start">
          <Box w="120px" flexShrink={0} borderRadius="18px" overflow="hidden">
            <SceneAvatar avatar={pickedScene?.avatar ?? null} fallbackInitial="A" className="aspect-[4/5] w-full" />
          </Box>
          <Box flex="1" minW="0">
            <select
              id={SCENE_FIELD_ID}
              aria-labelledby={SCENE_LEGEND_ID}
              aria-describedby={`${SCENE_HELP_ID} ${SCENE_NOTE_ID}`}
              value={draft.sceneId ?? ""}
              onChange={(e) => edit({ sceneId: e.target.value === "" ? null : e.target.value })}
              style={selectStyle}
            >
              <option value="">Brak</option>
              {scenes.templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
            <Text id={SCENE_NOTE_ID} fontSize="12.5px" color="#64748B" mt="8px">
              „Brak” = grupy bez sceny mają stronę terminu bez sceny i awatar systemowy na kaflach.
            </Text>
          </Box>
        </Box>
      </Box>

      {avatarBlock}

      <Box as="fieldset" {...fieldsetProps}>
        <Box as="legend" fontWeight="700" fontSize="15px" color="#0F172A" px="6px">
          Sceny użytkowników
        </Box>
        <label htmlFor={SCENES_FIELD_ID} style={labelStyle}>
          Limit scen na użytkownika
        </label>
        <Input
          id={SCENES_FIELD_ID}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxW="140px"
          value={draft.scenesRaw}
          aria-invalid={scenesError ? true : undefined}
          aria-describedby={scenesError ? `${SCENES_HELP_ID} ${SCENES_ERROR_ID}` : SCENES_HELP_ID}
          onChange={(e) => edit({ scenesRaw: e.target.value })}
        />
        <Text id={SCENES_HELP_ID} fontSize="12.5px" color="#64748B" mt="6px">
          Ile własnych scen może utworzyć jeden użytkownik (0–100). Obniżenie limitu zostawia istniejące sceny;
          użytkownicy powyżej limitu nie dodadzą nowych.
        </Text>
        {scenesError && (
          <Text id={SCENES_ERROR_ID} role="alert" fontSize="13px" fontWeight="600" color="#B23B3B" mt="6px">
            {scenesError}
          </Text>
        )}
      </Box>

      <PrimaryButton type="submit" loading={saving} disabled={value === null || scenesValue === null}>
        Zapisz
      </PrimaryButton>
      {saveError && (
        <Box role="alert" mt="12px" p="12px" bg="#FEE2E2" borderRadius="8px" fontSize="13px" color="#991B1B">
          {saveError}
        </Box>
      )}
      {saved && !saveError && (
        <Text role="status" mt="12px" fontSize="13px" fontWeight="600" color="#117B63">
          Zapisano ustawienia.
        </Text>
      )}
    </Box>
  );
}

function MeetingAvatarBox({
  avatar,
  onUpload,
  onDelete,
}: {
  avatar: MeetingAvatarResponse | null;
  onUpload: (file: File) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  async function run(write: () => Promise<unknown>) {
    setBusy(true);
    setAvatarError(null);
    try {
      await write();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type) || file.size > AVATAR_MAX_BYTES) {
      setAvatarError(AVATAR_FILE_ERROR);
      return;
    }
    void run(() => onUpload(file));
  }

  return (
    <Box as="section" aria-labelledby={AVATAR_HEADING_ID} {...fieldsetProps} pt="16px">
      <Heading as="h2" id={AVATAR_HEADING_ID} fontSize="15px" fontWeight="700" color="#0F172A" mb="4px">
        Domyślny awatar spotkania
      </Heading>
      <Text id={AVATAR_HELP_ID} fontSize="12.5px" color="#64748B">
        Kafel terminu lub grupy bez sceny (i bez domyślnej sceny z obrazem). Format 4:5, JPG/PNG/WebP do 15 MB.
      </Text>
      <Box display="flex" flexWrap="wrap" gap="18px" alignItems="flex-start" mt="12px">
        {avatar ? (
          <>
            <Box w="120px" position="relative" overflow="hidden" borderRadius="18px" className="aspect-[4/5]">
              <FittedImage src={avatar.url} fit={null} />
            </Box>
            <Box w="64px">
              <Box position="relative" overflow="hidden" borderRadius="8px" className="aspect-[4/5]">
                <FittedImage src={avatar.thumb_url} fit={null} />
              </Box>
              <Text fontSize="12px" color="#64748B" mt="4px">
                miniatura
              </Text>
            </Box>
          </>
        ) : (
          <Box w="120px" borderRadius="18px" overflow="hidden">
            <div className="flex aspect-[4/5] w-full items-center justify-center bg-primary font-serif text-[42px] font-extrabold text-on-primary">
              <span aria-hidden="true">A</span>
              <span className="sr-only">Kolor marki z inicjałem grupy</span>
            </div>
          </Box>
        )}
        <Box display="flex" flexDirection="column" gap="8px">
          <input
            ref={fileInput}
            type="file"
            accept={AVATAR_TYPES.join(",")}
            aria-label="Wgraj nowy awatar spotkania"
            aria-describedby={avatarError ? `${AVATAR_HELP_ID} ${AVATAR_ERROR_ID}` : AVATAR_HELP_ID}
            hidden
            onChange={handleFile}
          />
          <Button type="button" variant="outline" loading={busy} onClick={() => fileInput.current?.click()}>
            <span aria-hidden="true">⬆</span> Wgraj nowy
          </Button>
          {avatar && (
            <Button type="button" variant="outline" colorPalette="red" disabled={busy} onClick={() => void run(onDelete)}>
              Usuń (wróć do koloru marki)
            </Button>
          )}
        </Box>
      </Box>
      {avatarError && (
        <Text id={AVATAR_ERROR_ID} role="alert" fontSize="13px" fontWeight="600" color="#B23B3B" mt="10px">
          {avatarError}
        </Text>
      )}
    </Box>
  );
}
