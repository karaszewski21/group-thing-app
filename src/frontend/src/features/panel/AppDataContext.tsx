import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAppNavigate, useAppPathname } from "../../routing/navigation";
import { useAuth } from "../../auth/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { NOTIFICATIONS_KEY } from "../../hooks/useNotifications";
import { subscribePendingActionResolved } from "../../components/layout/pending/pendingActionResolved";
import { MY_PLAN_KEY } from "../../hooks/myPlanKey";
import { MY_PLEDGES_KEY } from "../../hooks/useMyPledges";
import { NEEDED_ITEMS_KEY } from "../../hooks/useNeededItems";
import { MY_ITEMS_PAGE_KEY } from "../../hooks/useMyItemsPage";
import { MY_TERMS_KEY } from "../../hooks/useMyTerms";
import type { CreateItemResult } from "../../hooks/useCreateItem";
import { GROUP_TERMS_KEY } from "../../hooks/useNearestGroupTerm";
import { TERM_KEY } from "../../hooks/useTerm";
import {
  createLightweightMembers,
  createOwnFamily,
  getGuardians,
  getMyFamilies,
  removeFamilyMember,
  renameFamily,
  updateChildBirthYear,
  type FamilyOut,
  type GuardianResponse,
} from "../../api/families";
import {
  createAdditionalMyCircle,
  getGroup,
  getMyAttendances,
  updateGroup,
  type GroupResponse,
  type MyAttendanceResponse,
} from "../../api/groups";
import {
  ACTIVE_LOCK_BALANCE_STATUSES,
  deleteInventoryItem,
  getInventoryItemBalance,
  getMyInventoryItems,
  type MyInventoryItemResponse,
} from "../../api/inventories";
import {
  getLeadershipsForPerson,
  getMyProfile,
  type MyProfileResponse,
} from "../../api/people";
import { getMyOrganization } from "../../api/organizations";
import {
  createNeededItem,
  createTerm,
  type TermResponse,
} from "../../api/terms";
import {
  createEmptyNeededItemQuickAddValue,
  type NeededItemQuickAddValue,
} from "../../utils/neededItemQuickAdd";
import { hasStatus, serverMessageOr } from "../../api/problem";
import { setItemFeatured as saveItemFeatured, setItemListingPreference, type ItemVisibility } from "../../api/itemListingPreferences";
import { descriptionRequestValue, isDescriptionTooLong, type GroupFormValue } from "../groups/GroupFormFields";
import { EMPTY_EVENT_DRAFT, type EventDraft } from "../events/eventDraft";
import { newTermDraft, type TermDraft } from "../terms/termDraft";
import { useFirstTermStepper } from "../terms/hooks/useFirstTermStepper";
import { createEmptyItemQuickAddValue, type ItemEditDraft, type ItemQuickAddValue } from "../../utils/itemQuickAdd";
import { defaultVisibility, ITEM_MODE_TO_RESERVATION_TYPE, RESERVATION_TYPE_TO_ITEM_MODE, type GuestTermCard, type ItemMode, type ModalKind, type NewFamilyMember, capacityText, circleTermPath, parseCapacity, parsePayment, priceText } from "../../utils/appHelpers";
import { type View, viewPath } from "../../routing/paths";
import { AppDataContext } from "./appDataStore";

/* ------------------------------------------------------------------ */
/*  Panel — warstwa stanu (state/effects/handlers/derived) wydzielona  */
/*  z AppPage.tsx w niezmienionej postaci. Render (widoki/nagłówek/  */
/*  nawigacja/modale) zostaje w AppPage.tsx i czyta stąd przez       */
/*  useAppData(). Zero zmian zachowania.                              */
/* ------------------------------------------------------------------ */

export type AppDataContextValue = ReturnType<typeof useAppDataValue>;

/** Each item's standing mode keyed by item id, seeded from `listing_mode`
 * (items without a mode are left out). */
function itemModesFrom(items: MyInventoryItemResponse[]): Record<string, ItemMode> {
  return Object.fromEntries(
    items
      .map(
        (it) => [it.id, it.listing_mode && RESERVATION_TYPE_TO_ITEM_MODE[it.listing_mode]] as const,
      )
      .filter((entry): entry is [string, ItemMode] => entry[1] != null),
  );
}

/** How often "Moje rzeczy" re-reads the items while some photos are still in
 * moderation (same cadence as the item page's photo poll). */
const PENDING_PHOTO_POLL_MS = 10_000;

function useAppDataValue() {
  const { logout } = useAuth();
  const navigate = useAppNavigate();
  // Entering a form page (`/groups/new`, `/add/term`) clears its stale
  // server error; the section itself is the App Router's page.
  const pathname = useAppPathname();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<MyProfileResponse | null>(null);
  const [myGroups, setMyGroups] = useState<GroupResponse[]>([]);
  const [family, setFamily] = useState<FamilyOut | null>(null);
  const [guardians, setGuardians] = useState<GuardianResponse[]>([]);
  const [myAttendances, setMyAttendances] = useState<MyAttendanceResponse[]>([]);
  const queryClient = useQueryClient();
  const [familyMemberError, setFamilyMemberError] = useState<string | null>(null);
  // The `/groups/:groupId/edit` form (name, visibility,
  // default place, capacity, price and payment link), seeded by `startEditGroup`.
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupForm, setEditGroupForm] = useState<GroupFormValue>({
    name: "",
    visibility: "PUBLIC",
    description: "",
    defaultLocationId: null,
    defaultCapacity: "",
    defaultPrice: "",
    defaultPaymentUrl: "",
    sceneTemplateId: null,
  });
  const [editGroupError, setEditGroupError] = useState<string | null>(null);
  // Optimistic item delete in the "Moje rzeczy" view.
  const [itemError, setItemError] = useState<string | null>(null);
  // `null` = no Organization created yet (404) — "Moja organizacja"/the
  // org-polish hint then link to the /organization create form; once an
  // Organization exists, both link straight to its public page instead.
  const [organizationSlug, setOrganizationSlug] = useState<string | null>(null);

  const setView = useCallback(
    (next: View) => navigate(viewPath(next)),
    [navigate],
  );
  const [modal, setModal] = useState<ModalKind>(null);
  // Inline (E2) server errors for the "Nowa grupa" / "Dodaj termin" pages —
  // cleared whenever the page is entered, so the many leave paths don't each
  // have to reset them.
  const [addGroupError, setAddGroupError] = useState<string | null>(null);
  const [addTermError, setAddTermError] = useState<string | null>(null);
  useEffect(() => {
    if (pathname === viewPath("groups/new")) setAddGroupError(null);
  }, [pathname]);
  useEffect(() => {
    if (pathname === viewPath("add/term")) setAddTermError(null);
  }, [pathname]);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  // --- lokalne, niepersystentne pola (patrz komentarz na górze pliku) ---
  const [itemModes, setItemModes] = useState<Record<string, ItemMode | null>>({});

  // --- formularz: dodaj grupę ---
  const emptyGroupForm = (): GroupFormValue => ({
    name: "",
    visibility: defaultVisibility(organizationSlug),
    description: "",
    defaultLocationId: null,
    defaultCapacity: "",
    defaultPrice: "",
    defaultPaymentUrl: "",
    sceneTemplateId: null,
  });
  const [groupForm, setGroupForm] = useState<GroupFormValue>(emptyGroupForm);
  // Not on entering /groups/new: coming back from /places/new (its place
  // picker's "+") must keep the visibility the user already chose.
  useEffect(() => {
    setGroupForm((form) => ({ ...form, visibility: defaultVisibility(organizationSlug) }));
  }, [organizationSlug]);

  // --- formularz: nowe wydarzenie (/add/event) — kept here so it survives
  // a trip to /places/new from its place picker ---
  const [eventDraft, setEventDraft] = useState<EventDraft>(EMPTY_EVENT_DRAFT);
  const [eventBanner, setEventBanner] = useState<File | null>(null);
  // `/events/:id/edit` — kept here for the same trip, seeded once per event.
  const [eventEdit, setEventEdit] = useState<{ eventId: string; draft: EventDraft } | null>(null);

  // --- formularz: nowa rzecz (/add/product) and /items/:id/edit — kept here
  // for the same trip. `itemDraft` + `itemPhotos` are cleared after a
  // successful create; `itemEdit` (seeded once per item) after a save or
  // "Anuluj". `itemCreated` is the draft's item already registered when its
  // POINTS offer failed, so a retry after a remount only repeats the offer;
  // it is cleared with the draft. ---
  const [itemDraft, setItemDraft] = useState<ItemQuickAddValue>(createEmptyItemQuickAddValue);
  const [itemPhotos, setItemPhotos] = useState<File[]>([]);
  const [itemCreated, setItemCreated] = useState<CreateItemResult | null>(null);
  const [itemEdit, setItemEdit] = useState<{ itemId: string; draft: ItemEditDraft } | null>(null);

  // --- /terms/:termId/edit and the first-term stepper — kept here for the
  // same trip. `termEdit` (seeded once per term) is cleared on save and
  // cancel; the stepper's draft lifecycle lives in `useFirstTermStepper`. ---
  const [termEdit, setTermEdit] = useState<{ termId: string; draft: TermDraft } | null>(null);
  const firstGroup = myGroups[0];
  const firstTermDefaults = useMemo(
    () =>
      newTermDraft(
        firstGroup?.default_location ?? null,
        firstGroup?.default_capacity ?? null,
        firstGroup?.default_price ?? null,
        firstGroup?.default_payment_url ?? null,
      ),
    [firstGroup],
  );
  const firstTerm = useFirstTermStepper(setModal, firstTermDefaults);
  // The stepper's „＋ Utwórz własną scenę” (or „Moje sceny” at the limit) leaves for /scenes: the sheet
  // closes keeping its draft, and reopens on coming back to the page it was
  // opened on (a trip through the /scenes pages keeps it pending).
  const { closeStepperForPlace } = firstTerm;
  const previousPathname = useRef(pathname);
  const sceneTripOrigin = useRef<string | null>(null);
  useEffect(() => {
    const from = previousPathname.current;
    if (from === pathname) return;
    previousPathname.current = pathname;
    if (isScenesPath(pathname) && modal === "pierwszy-termin") {
      sceneTripOrigin.current = from;
      closeStepperForPlace();
    } else if (sceneTripOrigin.current !== null && !isScenesPath(pathname)) {
      if (pathname === sceneTripOrigin.current) setModal("pierwszy-termin");
      sceneTripOrigin.current = null;
    }
  }, [pathname, modal, closeStepperForPlace]);

  // --- formularz: dodaj termin ---
  const [termGroupId, setTermGroupId] = useState<string | null>(null);
  const [termDate, setTermDate] = useState("");
  const [termDescription, setTermDescription] = useState("");
  const [termLocationId, setTermLocationId] = useState<string | null>(null);
  // Raw input text; `parseCapacity` turns it into the request value.
  const [termCapacity, setTermCapacity] = useState("");
  // Raw input texts; `parsePayment` turns them into the request values.
  const [termPrice, setTermPrice] = useState("");
  const [termPaymentUrl, setTermPaymentUrl] = useState("");
  // The picked attendance level; `null` until `AddTermView` preselects the
  // lowest one (and then omitted, so the server applies that default).
  const [termAttendancePoints, setTermAttendancePoints] = useState<number | null>(null);
  // The picked scene; `null` = as in the group.
  const [termSceneTemplateId, setTermSceneTemplateId] = useState<string | null>(null);
  const [neededDraft, setNeededDraft] = useState<NeededItemQuickAddValue[]>([]);
  const [draftNeededItem, setDraftNeededItem] = useState<NeededItemQuickAddValue>(
    createEmptyNeededItemQuickAddValue(),
  );

  // --- Moje rzeczy (realny Inventory/InventoryItem/Product) ---
  const [items, setItems] = useState<MyInventoryItemResponse[]>([]);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  // Sequences writes to `items`/`itemModes`: bumped by each items read
  // (`load`, `refreshItems`) when it starts and by each mode save when it
  // lands. A read applies its response only if nothing bumped it since it
  // started, so a slow poll cannot flip a just-saved toggle back.
  const itemsSeqRef = useRef(0);

  const load = useCallback(async (options?: { silent?: boolean }) => {
    // `silent` skips the full-page "Wczytywanie…" early-return branch — used
    // when an open modal or a half-filled form needs `myGroups` refreshed in
    // the background without being unmounted.
    if (!options?.silent) setLoading(true);
    setError(null);
    try {
      const me = await getMyProfile();
      setProfile(me);

     
      const leaderships = await getLeadershipsForPerson(me.id);

      const itemsSeq = ++itemsSeqRef.current;
      const myItems = await getMyInventoryItems();
      if (itemsSeq === itemsSeqRef.current) {
        setItems(myItems);
        setItemModes(itemModesFrom(myItems));
      }

      const activeLeaderships = leaderships.filter((l) => l.valid_to === null);

      // "Rodzina" section (§7).
     
      const myFamilies = await getMyFamilies();
      const myFamily = myFamilies[0] ?? null;
      setFamily(myFamily);
      setGuardians(myFamily ? await getGuardians(myFamily.id) : []);

     
      try {
        const organization = await getMyOrganization();
        setOrganizationSlug(organization.slug);
      } catch {
        // No Organization yet (404) — links fall back to the create form.
        setOrganizationSlug(null);
      }

      // "Zapisane zajęcia" (§R9) — read-only home-screen section. Guarded so
      // a failure here still lets the rest of the home view render.
      try {
        setMyAttendances(await getMyAttendances());
      } catch {
        setMyAttendances([]);
      }

      // "Zadeklarowane rzeczy" and the notification bell read their own queries.
      // So do the terms of "Spotkania" and of the group pages.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [MY_PLEDGES_KEY] }),
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: [MY_TERMS_KEY] }),
        queryClient.invalidateQueries({ queryKey: [MY_ITEMS_PAGE_KEY] }),
        queryClient.invalidateQueries({ queryKey: [GROUP_TERMS_KEY] }),
        queryClient.invalidateQueries({ queryKey: [TERM_KEY] }),
      ]);

     
      // A group deleted between the leadership read and these
      // fetches answers 404; skip it instead of failing the whole panel.
      async function unlessGone<T>(request: Promise<T>): Promise<T | null> {
        try {
          return await request;
        } catch (err) {
          if (hasStatus(err, 404)) return null;
          throw err;
        }
      }
      const getGroups = async (groupIds: string[]) =>
        (await Promise.all(groupIds.map((id) => unlessGone(getGroup(id))))).filter(
          (group): group is GroupResponse => group !== null,
        );

      const ledGroups = await getGroups(activeLeaderships.map((l) => l.to_group_id));
      setMyGroups(ledGroups);
    } catch (err) {
     
      setError(err instanceof Error ? err.message : "Nie udało się wczytać panelu");
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, [queryClient]);

  useEffect(() => {
    void load();
  }, [load]);

  // The app-wide pending-actions host resolved something this panel shows.
  useEffect(() => subscribePendingActionResolved(() => void load({ silent: true })), [load]);

  // Items-only re-read (not the full `load()`, which would also re-fetch
  // groups, terms and notifications). A failure keeps the current list; the
  // next poll tick or reload retries. A response overtaken by a newer read or
  // a mode save (`itemsSeqRef`) is dropped; the next tick re-syncs.
  const refreshItems = useCallback(async () => {
    const seq = ++itemsSeqRef.current;
    try {
      const myItems = await getMyInventoryItems();
      if (seq !== itemsSeqRef.current) return;
      setItems(myItems);
      setItemModes(itemModesFrom(myItems));
      // The paged "Moje rzeczy" list re-reads which items it shows.
      await queryClient.invalidateQueries({ queryKey: [MY_ITEMS_PAGE_KEY] });
    } catch {
      // Stale data stays on screen until the next refresh.
    }
  }, [queryClient]);

  // While any item's photos are in moderation, re-read the items every 10 s
  // so the "Zdjęcia w moderacji" pill and thumbnail update after approval. Runs only while the tab is visible;
  // `visibilitychange` re-arms or pauses it.
  const anyPhotosPending = items.some((it) => it.photos_moderation_pending);
  useEffect(() => {
    if (!anyPhotosPending) return;
    let interval: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (interval !== null) clearInterval(interval);
      interval = null;
    };
    const sync = () => {
      if (document.visibilityState === "visible") {
        if (interval === null) {
          interval = setInterval(() => void refreshItems(), PENDING_PHOTO_POLL_MS);
        }
      } else {
        stop();
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stop();
    };
  }, [anyPhotosPending, refreshItems]);

  useEffect(() => {
    if (!toast) return;
    // Long server messages (e.g. a 409 conflict) need
    // more reading time than the short confirmations.
    const t = setTimeout(() => setToast(""), Math.max(2200, toast.length * 45));
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- grupy ---------- */

  async function handleAddGroup() {
    const defaultCapacity = parseCapacity(groupForm.defaultCapacity);
    const payment = parsePayment(groupForm.defaultPrice, groupForm.defaultPaymentUrl);
    if (
      !groupForm.name.trim() ||
      defaultCapacity === undefined ||
      payment === undefined ||
      isDescriptionTooLong(groupForm.description)
    ) {
      return;
    }
    setBusy(true);
    setAddGroupError(null);
    try {
      // Non-idempotent — an organizer who already leads a Circle still gets
      // a genuinely NEW one here.
      await createAdditionalMyCircle({
        name: groupForm.name.trim(),
        visibility: groupForm.visibility,
        description: descriptionRequestValue(groupForm.description),
        default_location_id: groupForm.defaultLocationId,
        default_capacity: defaultCapacity,
        default_price: payment.price,
        default_payment_url: payment.payment_url,
        scene_template_id: groupForm.sceneTemplateId,
      });
      setGroupForm(emptyGroupForm());
      navigate(viewPath("groups"));
      showToast("Dodano grupę");
      await Promise.all([load(), queryClient.invalidateQueries({ queryKey: [MY_PLAN_KEY] })]);
    } catch (err) {
      setAddGroupError(serverMessageOr(err, "Nie udało się dodać grupy"));
      // A 409 is the plan's group limit: refresh the usage behind the hint.
      if (hasStatus(err, 409)) await queryClient.invalidateQueries({ queryKey: [MY_PLAN_KEY] });
    } finally {
      setBusy(false);
    }
  }

  /* ---------- terminy ---------- */

  function addDraftNeededItem() {
    if (!draftNeededItem.name.trim()) return;
    setNeededDraft((prev) => [
      ...prev,
      { ...draftNeededItem, name: draftNeededItem.name.trim(), description: draftNeededItem.description.trim() },
    ]);
    setDraftNeededItem(createEmptyNeededItemQuickAddValue());
  }

  /** Picks the group of the "Dodaj termin" form and prefills its default place, capacity, price and payment link. */
  function selectTermGroup(groupId: string | null) {
    const group = myGroups.find((g) => g.id === groupId);
    setTermGroupId(groupId);
    setTermLocationId(group?.default_location?.id ?? null);
    setTermCapacity(capacityText(group?.default_capacity));
    setTermPrice(priceText(group?.default_price));
    setTermPaymentUrl(group?.default_payment_url ?? "");
    setTermSceneTemplateId(null);
  }

  function removeDraftNeededItem(index: number) {
    setNeededDraft((prev) => prev.filter((_, i) => i !== index));
  }

  /** Creates the term and its needed items, then leaves the "Dodaj termin"
   * page for "Spotkania". */
  async function handleAddTerm() {
    const capacity = parseCapacity(termCapacity);
    const payment = parsePayment(termPrice, termPaymentUrl);
    if (!termGroupId || !termDate || capacity === undefined || payment === undefined) return;
    setBusy(true);
    setAddTermError(null);
    try {
      let term: TermResponse;
      try {
        term = await createTerm({
          group_id: termGroupId,
          occurs_on: termDate,
          description: termDescription || undefined,
          location_id: termLocationId,
          capacity,
          // Always explicit: the form already starts from the group's defaults.
          price: payment.price,
          payment_url: payment.payment_url,
          ...(termAttendancePoints !== null && { attendance_points: termAttendancePoints }),
          scene_template_id: termSceneTemplateId,
        });
      } catch (err) {
        setAddTermError(serverMessageOr(err, "Nie udało się dodać terminu"));
        return;
      }
      // Needed-item names are moderated only after the term exists, so a
      // rejected name cannot roll the term back: keep going, then report
      // every rejected name in one toast (re-added via "Edytuj termin").
      const rejected: string[] = [];
      let firstMessage: string | null = null;
      for (const draft of neededDraft) {
        try {
          await createNeededItem({
            term_id: term.id,
            name: draft.name,
            description: draft.description || undefined,
          });
        } catch (err) {
          rejected.push(draft.name);
          firstMessage ??= serverMessageOr(err, "Nie udało się dodać rzeczy");
        }
      }
      selectTermGroup(null);
      setTermDate("");
      setTermDescription("");
      setTermAttendancePoints(null);
      setNeededDraft([]);
      await queryClient.invalidateQueries({ queryKey: [NEEDED_ITEMS_KEY] });
      navigate(viewPath("meetings"));
      showToast(
        rejected.length > 0
          ? `Termin dodany, ale nie dodano rzeczy: ${rejected.join(", ")} — ${firstMessage}`
          : "Dodano termin",
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  /* ---------- rzeczy ---------- */

  async function setItemMode(itemId: string, mode: ItemMode) {
    // Defense-in-depth: `MyItemsView` already disables the toggle buttons
    // while an item is locked (Bug #1 fix), but re-check here too, since
    // the client-side disable is UX, not the sole guard.
    const balance = await getInventoryItemBalance(itemId);
    if (ACTIVE_LOCK_BALANCE_STATUSES.includes(balance.status)) return;
    const next = itemModes[itemId] === mode ? null : mode;
    setItemError(null);
    try {
      // Only the mode: the server keeps the item's current visibility.
      const saved = await setItemListingPreference(
        itemId,
        next ? ITEM_MODE_TO_RESERVATION_TYPE[next] : null,
      );
      // Reads started before this save may carry the old mode — drop them.
      itemsSeqRef.current++;
      setItemModes((prev) => ({ ...prev, [itemId]: next }));
      // The saved price (set only for POINTS) feeds the card's price chip;
      // a cleared or new listing is never featured (audit M2).
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? {
                ...i,
                listing_visibility: saved?.visibility ?? null,
                points_price: saved?.points_price ?? null,
                is_featured: saved?.is_featured ?? false,
              }
            : i,
        ),
      );
      // A mode filter may no longer match the item.
      await queryClient.invalidateQueries({ queryKey: [MY_ITEMS_PAGE_KEY] });
    } catch (err) {
      // A toast, not `itemError`: that one renders below the whole list,
      // off-screen on a phone. The refresh resyncs the card with the server
      // (e.g. after a 409).
      showToast(serverMessageOr(err, "Nie udało się zapisać trybu — spróbuj ponownie"));
      void refreshItems();
    }
  }

  function setItemVisibilityLocally(itemId: string, visibility: ItemVisibility | null, isFeatured?: boolean) {
    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? { ...i, listing_visibility: visibility, ...(isFeatured !== undefined ? { is_featured: isFeatured } : {}) }
          : i,
      ),
    );
  }

  /** The "Moje rzeczy" visibility toggle. Always sends the item's current
   * `mode` with the visibility (audit M6): a visibility-only body is
   * rejected by the server and must never clear a listing. */
  async function setItemVisibility(itemId: string, mode: ItemMode, visibility: ItemVisibility) {
    try {
      const saved = await setItemListingPreference(itemId, ITEM_MODE_TO_RESERVATION_TYPE[mode], visibility);
      itemsSeqRef.current++;
      setItemVisibilityLocally(itemId, saved?.visibility ?? visibility, saved?.is_featured);
    } catch (err) {
      showToast(serverMessageOr(err, "Nie udało się zapisać widoczności — spróbuj ponownie"));
      void refreshItems();
    }
  }

  /** The "Moje rzeczy" star. A 409 (not listed, featuring off, the limit
   * reached) is shown verbatim, then the list resyncs with the server. */
  async function setItemFeatured(itemId: string, featured: boolean) {
    try {
      const saved = await saveItemFeatured(itemId, featured);
      itemsSeqRef.current++;
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, is_featured: saved.is_featured } : i)));
    } catch (err) {
      showToast(serverMessageOr(err, "Nie udało się zapisać wyróżnienia — spróbuj ponownie"));
      void refreshItems();
    }
  }

  /* ---------- rodzina ---------- */

  /** The family pages (`/family/new`, `/family/edit`, `/family/members/…`)
   * keep their form state and navigate themselves; each save resolves to the
   * inline error message, or `null` once saved and reloaded. */
  async function handleCreateFamily(name: string): Promise<string | null> {
    setBusy(true);
    try {
      await createOwnFamily(name);
      await load({ silent: true });
      showToast("Rodzina utworzona");
      return null;
    } catch (err) {
      return serverMessageOr(err, "Nie udało się założyć rodziny — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddFamilyMember(member: NewFamilyMember): Promise<string | null> {
    setBusy(true);
    try {
      await createLightweightMembers([
        {
          name: member.name,
          role_type: member.roleType,
          ...(member.birthYear !== null && { birth_year: member.birthYear }),
        },
      ]);
      await load({ silent: true });
      showToast("Dodano członka rodziny");
      return null;
    } catch (err) {
      return serverMessageOr(err, "Nie udało się dodać członka rodziny — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  /** Resolves to the inline error message, or `null` once saved. */
  async function saveChildBirthYear(member: GuardianResponse, birthYear: number | null): Promise<string | null> {
    if (!family) return null;
    setBusy(true);
    try {
      await updateChildBirthYear(family.id, member.family_membership_id, birthYear);
      await load({ silent: true });
      showToast("Zapisano rok urodzenia");
      return null;
    } catch (err) {
      return serverMessageOr(err, "Nie udało się zapisać roku urodzenia — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveFamilyMember(g: GuardianResponse) {
    if (!family) return;
    setBusy(true);
    setFamilyMemberError(null);
    try {
      await removeFamilyMember(family.id, g.family_membership_id);
      await load({ silent: true });
    } catch (err) {
      setFamilyMemberError(serverMessageOr(err, "Nie udało się usunąć członka rodziny — spróbuj ponownie"));
    } finally {
      setBusy(false);
    }
  }

  async function saveRenameFamily(name: string): Promise<string | null> {
    if (!family) return null;
    setBusy(true);
    try {
      await renameFamily(family.id, name);
      await load({ silent: true });
      showToast("Zmieniono nazwę rodziny");
      return null;
    } catch (err) {
      return serverMessageOr(err, "Nie udało się zmienić nazwy rodziny — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  /* ---------- strona "Edytuj grupę" (nazwa, widoczność, stałe miejsce, ile miejsc) ---------- */

  function startEditGroup(group: GroupResponse) {
    setEditingGroupId(group.id);
    setEditGroupForm({
      name: group.name,
      visibility: group.visibility,
      description: group.description ?? "",
      defaultLocationId: group.default_location?.id ?? null,
      defaultCapacity: capacityText(group.default_capacity),
      defaultPrice: priceText(group.default_price),
      defaultPaymentUrl: group.default_payment_url ?? "",
      sceneTemplateId: group.scene_template_id,
    });
    setEditGroupError(null);
  }

  async function saveEditGroup() {
    const group = myGroups.find((g) => g.id === editingGroupId);
    if (!group) return;
    const name = editGroupForm.name.trim();
    const defaultCapacity = parseCapacity(editGroupForm.defaultCapacity);
    const payment = parsePayment(editGroupForm.defaultPrice, editGroupForm.defaultPaymentUrl);
    if (!name || defaultCapacity === undefined || payment === undefined || isDescriptionTooLong(editGroupForm.description)) {
      return;
    }
    setBusy(true);
    setEditGroupError(null);
    try {
      // One PATCH with every field: `name` is required, a `null` place, capacity, description, price or link clears it,
      // and a `null` scene is the admin default.
      await updateGroup(group.id, {
        name,
        visibility: editGroupForm.visibility,
        description: descriptionRequestValue(editGroupForm.description),
        default_location_id: editGroupForm.defaultLocationId,
        default_capacity: defaultCapacity,
        default_price: payment.price,
        default_payment_url: payment.payment_url,
        scene_template_id: editGroupForm.sceneTemplateId,
      });
      setEditingGroupId(null);
      navigate(viewPath("groups"));
      showToast("Zapisano zmiany grupy");
      await load({ silent: true });
    } catch (err) {
      setEditGroupError(serverMessageOr(err, "Nie udało się zapisać zmian — spróbuj ponownie"));
    } finally {
      setBusy(false);
    }
  }

  /* ---------- rzeczy: usuwanie ---------- */

  async function handleDeleteItem(itemId: string) {
    const index = items.findIndex((i) => i.id === itemId);
    if (index === -1) return;
    const removed = items[index];
    setItemError(null);
    // Drop any in-flight items refresh so it can't resurrect the removed item.
    itemsSeqRef.current++;
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    showToast("Usunięto");
    try {
      await deleteInventoryItem(itemId);
      await queryClient.invalidateQueries({ queryKey: [MY_ITEMS_PAGE_KEY] });
    } catch {
      setItems((prev) => {
        const next = [...prev];
        next.splice(index, 0, removed);
        return next;
      });
      setItemError("Nie udało się usunąć — przywrócono pozycję");
    }
  }

  // The "Zapisane" cards: my RSVPs, sorted by date. "Spotkania" adds the
  // family circles' other terms page by page.
  const savedCards: GuestTermCard[] = myAttendances
    .map((a) => ({
      termId: a.term_id,
      attendanceId: a.attendance_id,
      occursOn: a.occurs_on,
      groupName: a.group_name,
      description: a.description,
      href: circleTermPath(a.organizer_slug, a.group_id, a.term_id),
      location: a.location,
      capacity: a.capacity,
      attendeeCount: a.attendee_count,
      price: a.price,
      paymentStatus: a.payment_status,
    }))
    .sort((a, b) => a.occursOn.localeCompare(b.occursOn));

  return {
    // --- auth ---
    logout,
    // --- state values ---
    loading,
    error,
    profile,
    myGroups,
    savedCards,
    family,
    guardians,
    familyMemberError,
    editingGroupId,
    editGroupForm,
    editGroupError,
    addGroupError,
    addTermError,
    itemError,
    organizationSlug,
    /** The user's public-URL prefix: their Organization slug, else their party id. */
    ownSlug: organizationSlug ?? profile?.party_id ?? "",
    modal,
    toast,
    busy,
    itemModes,
    groupForm,
    eventDraft,
    eventBanner,
    eventEdit,
    itemDraft,
    itemPhotos,
    itemCreated,
    itemEdit,
    termEdit,
    firstTermDraft: firstTerm.firstTermDraft,
    termGroupId,
    termDate,
    termDescription,
    termLocationId,
    termCapacity,
    termPrice,
    termPaymentUrl,
    termAttendancePoints,
    termSceneTemplateId,
    neededDraft,
    draftNeededItem,
    items,
    // --- setters the render calls directly ---
    setView,
    setProfile,
    setModal,
    /** The first-term stepper's trigger: opens it with a fresh draft. */
    openFirstTermStepper: firstTerm.openStepper,
    setGroupForm,
    setEventDraft,
    setEventBanner,
    setEventEdit,
    setItemDraft,
    setItemPhotos,
    setItemCreated,
    setItemEdit,
    setTermEdit,
    setFirstTermDraft: firstTerm.setFirstTermDraft,
    closeStepper: firstTerm.closeStepper,
    closeStepperForPlace: firstTerm.closeStepperForPlace,
    selectTermGroup,
    setTermDate,
    setTermDescription,
    setTermLocationId,
    setTermCapacity,
    setTermPrice,
    setTermPaymentUrl,
    setTermAttendancePoints,
    setTermSceneTemplateId,
    setDraftNeededItem,
    setEditGroupForm,
    // --- derived ---
    showToast,
    load,
    /** Items-only re-read of "Moje rzeczy" (e.g. after an item's place changed). */
    refreshItems,
    // --- handlers ---
    handleAddGroup,
    addDraftNeededItem,
    removeDraftNeededItem,
    handleAddTerm,
    setItemMode,
    setItemVisibility,
    setItemFeatured,
    handleCreateFamily,
    handleAddFamilyMember,
    handleRemoveFamilyMember,
    saveChildBirthYear,
    saveRenameFamily,
    startEditGroup,
    /** Forgets an unsaved edit form, so it cannot overwrite a change made elsewhere. */
    discardGroupEdit: () => setEditingGroupId(null),
    saveEditGroup,
    handleDeleteItem,
  };
}

function isScenesPath(pathname: string): boolean {
  return pathname === viewPath("scenes") || pathname.startsWith(`${viewPath("scenes")}/`);
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const value = useAppDataValue();
  return (
    <AppDataContext value={value}>
      {children}
    </AppDataContext>
  );
}
