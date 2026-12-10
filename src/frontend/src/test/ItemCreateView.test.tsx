import { Activity } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemCreateView } from "../features/items/ItemCreateView";
import { FailedPhotosNotice } from "../features/product/blocks/ItemHeader";
import * as inventoriesApi from "../api/inventories";
import * as peopleApi from "../api/people";
import * as productsApi from "../api/products";
import * as categoriesApi from "../api/categories";
import * as locationsApi from "../api/locations";
import * as listingApi from "../api/itemListingPreferences";
import * as pointsApi from "../api/points";
import { ApiError } from "../api/client";
import type { Category } from "../api/categories";
import type { InventoryItemResponse, InventoryResponse, MyInventoryItemResponse } from "../api/inventories";
import type { MyProfileResponse } from "../api/people";
import type { ProductResponse } from "../api/products";
import { useAppParams } from "../routing/navigation";
import { createEmptyItemQuickAddValue, type ItemQuickAddValue } from "../utils/itemQuickAdd";
import { makeLocality, makeLocationResponse } from "./fixtures/locations";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

/** A stand-in for the panel's AppDataContext: the item draft slices live
 * outside the page, so they survive its unmount as they do in the panel. */
const panel = vi.hoisted(() => {
  let state: Record<string, unknown> = {};
  const listeners = new Set<() => void>();
  function set(key: string, next: unknown) {
    const value = typeof next === "function" ? (next as (prev: unknown) => unknown)(state[key]) : next;
    state = { ...state, [key]: value };
    listeners.forEach((listener) => listener());
  }
  return {
    reset(initial: Record<string, unknown>) {
      state = initial;
    },
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setters: {
      setItemDraft: (next: unknown) => set("itemDraft", next),
      setItemPhotos: (next: unknown) => set("itemPhotos", next),
      setItemCreated: (next: unknown) => set("itemCreated", next),
    },
  };
});

vi.mock("../features/panel/appDataStore", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAppData: () => ({ ...useSyncExternalStore(panel.subscribe, panel.get), ...panel.setters }),
  };
});

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "token-a" }) }));

vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

vi.mock("../api/inventories", () => ({
  getOrCreatePersonalInventory: vi.fn(),
  registerInventoryItem: vi.fn(),
}));

vi.mock("../api/people", () => ({
  getMyProfile: vi.fn(),
}));

vi.mock("../api/products", () => ({
  resolveProduct: vi.fn(),
  addProductPhoto: vi.fn(),
  updateProductDescription: vi.fn(),
}));

vi.mock("../api/categories", () => ({
  getCategories: vi.fn(),
}));

vi.mock("../api/points", () => ({
  getItemPointsValue: vi.fn(),
}));

vi.mock("../api/itemListingPreferences", () => ({
  setItemListingPreference: vi.fn(),
}));

// Ids are UUID strings at runtime; some API types still declare `number`.
const ACCOUNT_USER_ID = "0b1c2d3e-4f50-4617-8a29-3b4c5d6e7f80";

const MY_PROFILE: MyProfileResponse = {
  id: "profile-1",
  party_id: "party-1",
  account_user_id: ACCOUNT_USER_ID,
  display_name: "Anna",
  email: null,
  bio: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_organizer: false,
  page_layout: "BANNER",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  media: [],
  email_verified: null,
};
const INVENTORY_ID = "1c2d3e4f-5061-4728-9b3a-4c5d6e7f8091";
const PRODUCT_ID = "2d3e4f50-6172-4839-8c4b-5d6e7f8091a2";
const NEW_ITEM_ID = "3e4f5061-7283-494a-9d5c-6e7f8091a2b3";
const CAT_KIDS = "4f506172-8394-4a5b-8e6d-7f8091a2b3c4";
const CAT_STROLLERS = "50617283-94a5-4b6c-9f7e-8091a2b3c4d5";
const CAT_TOYS = "6172839a-a5b6-4c7d-8e8f-91a2b3c4d5e6";

const KETY = makeLocationResponse();
const POZNAN = makeLocationResponse({
  id: "loc-2",
  locality: makeLocality({ id: "0969400", name: "Poznań", gmina: "Poznań", powiat: "Poznań", voivodeship: "wielkopolskie" }),
  label: "Poznań, wielkopolskie",
});
const DRAFT = "Zapisz jako wersję roboczą";
const PLACE_ERROR = "Wybierz miejsce odbioru.";

const CONFLICT_MESSAGE = "Ustaw lokalizację przedmiotu, aby go wystawić";
const PHOTO_HINT = "Dodaj przynajmniej jedno zdjęcie, aby wystawić za punkty.";
const PHOTO_SUMMARY = "Dodaj zdjęcie, aby wystawić za punkty";
const LIMIT_MESSAGE = "Masz już maksymalną liczbę ofert za punkty (5).";

function category(id: string, name: string, parent_id: string | null, sort_order: number): Category {
  return {
    id,
    name,
    description: null,
    parent_id,
    sort_order,
    product_count: 0,
    size_class: null,
    created_at: "",
    updated_at: "",
  };
}

function myItem(id: string, location_id: string | null, created_at: string): MyInventoryItemResponse {
  return {
    id,
    inventory_id: INVENTORY_ID,
    owner_inventory_id: INVENTORY_ID,
    product_id: PRODUCT_ID,
    product_name: "Rowerek",
    condition: "GOOD",
    listing_status: "DRAFT",
    added_at: created_at,
    created_at,
    updated_at: created_at,
    listing_mode: null,
    listing_visibility: null,
    points_price: null,
    is_featured: false,
    photos_moderation_pending: false,
    location_id,
    points_value: null,
    balance_status: "AVAILABLE",
    reservation_id: null,
    pending_proposals: 0,
  };
}

function storedDraft(): ItemQuickAddValue {
  return panel.get().itemDraft as ItemQuickAddValue;
}

function NewItemProbe() {
  const { id } = useAppParams();
  return (
    <>
      <p>ITEM PAGE {id}</p>
      <p>DRAFT NAME [{storedDraft().name}]</p>
      <FailedPhotosNotice />
    </>
  );
}

function renderPage() {
  return renderWithRoute(<ItemCreateView />, {
    url: "/add/product",
    pattern: "/add/product",
    routes: { "/ania/product/:id": <NewItemProbe /> },
    wrapper: createQueryWrapper(),
  });
}

/** The picked place's „Zmień” button, described by the place's title. */
function placeChange() {
  return screen.getByRole("button", { name: "Zmień miejsce" });
}

/** Waits for the place card to show `label`. */
async function expectPlace(label: string) {
  await waitFor(() => expect(placeChange()).toHaveAccessibleDescription(label));
}

/** Waits for the empty place field („+ Wybierz miejsce”). */
async function expectNoPlace() {
  return waitFor(() => screen.getByRole("button", { name: "Wybierz miejsce" }));
}

/** Picks a condition through the „Stan rzeczy” sheet. */
function chooseCondition(label: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Stan/ }));
  const sheet = screen.getByRole("dialog", { name: "Stan rzeczy" });
  fireEvent.click(within(sheet).getByRole("button", { name: new RegExp(`^${label} `) }));
}

function summary() {
  return document.getElementById("item-create-summary");
}

function categoryTrigger() {
  return screen.getByRole("button", { name: /^Kategoria/ });
}

function actionButtons() {
  return ["Wystaw", DRAFT].map((name) => screen.getByRole("button", { name }));
}

function modeButton(name: string) {
  return within(screen.getByRole("group", { name: "Tryb oferty" })).getByRole("button", { name });
}

/** Picks Dzieci › Wózki through the tree picker sheet. */
async function chooseStrollers() {
  categoryTrigger().focus();
  fireEvent.click(categoryTrigger());
  fireEvent.click(await screen.findByRole("button", { name: "Dzieci" }));
  fireEvent.click(screen.getByRole("button", { name: "Wózki" }));
  await waitFor(() => expect(categoryTrigger()).toHaveTextContent("Wózki"));
}

/** Fills the name and category; the only saved place (Kęty) is prefilled. */
async function fillForm(name = "Rowerek") {
  const view = renderPage();
  await expectPlace(KETY.label);
  fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: name } });
  await chooseStrollers();
  return view;
}

function addPhoto(file: File) {
  fireEvent.change(screen.getByLabelText("Dodaj zdjęcia"), { target: { files: [file] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  panel.reset({
    ownSlug: "ania",
    items: [],
    refreshItems: vi.fn(async () => {}),
    itemDraft: createEmptyItemQuickAddValue(),
    itemPhotos: [],
    itemCreated: null,
  });
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([KETY]);
  vi.mocked(categoriesApi.getCategories).mockResolvedValue([
    category(CAT_KIDS, "Dzieci", null, 0),
    category(CAT_STROLLERS, "Wózki", CAT_KIDS, 0),
    category(CAT_TOYS, "Zabawki", CAT_KIDS, 1),
  ]);
  vi.mocked(peopleApi.getMyProfile).mockResolvedValue(MY_PROFILE);
  vi.mocked(inventoriesApi.getOrCreatePersonalInventory).mockResolvedValue({
    id: INVENTORY_ID,
  } as unknown as InventoryResponse);
  vi.mocked(productsApi.resolveProduct).mockResolvedValue({
    id: PRODUCT_ID,
  } as unknown as ProductResponse);
  vi.mocked(inventoriesApi.registerInventoryItem).mockResolvedValue({
    id: NEW_ITEM_ID,
  } as unknown as InventoryItemResponse);
  vi.mocked(pointsApi.getItemPointsValue).mockResolvedValue({
    points_value: 40,
    price_min: 20,
    price_max: 60,
    price_step: 10,
  });
  let preview = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${(preview += 1)}`);
  URL.revokeObjectURL = vi.fn();
});

describe("ItemCreateView", () => {
  it("keeps Wystaw and the draft action aria-disabled until a name and a category are set", async () => {
    renderPage();

    expect(screen.getByRole("region", { name: "Dodaj rzecz" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Typ")).not.toBeInTheDocument();
    expect(screen.queryByText(/Moje rzeczy/)).not.toBeInTheDocument();
    for (const button of actionButtons()) {
      expect(button).toHaveAttribute("type", "button");
      expect(button).toHaveAttribute("aria-disabled", "true");
      // Still focusable, so keyboard users reach the missing-fields hint.
      expect(button).toBeEnabled();
      button.focus();
      expect(button).toHaveFocus();
    }

    await expectPlace(KETY.label);
    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "   " } });
    await chooseStrollers();
    for (const button of actionButtons()) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
    }
    expect(productsApi.resolveProduct).not.toHaveBeenCalled();
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "Rowerek" } });
    for (const button of actionButtons()) {
      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute("aria-disabled");
    }
  });

  it("says in the bottom bar what is missing, and what Wystaw will do once nothing is", async () => {
    renderPage();
    await expectPlace(KETY.label);

    const missing = "Uzupełnij nazwę i kategorię";
    expect(summary()).toHaveTextContent(missing);
    for (const button of actionButtons()) expect(button).toHaveAccessibleDescription(missing);

    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "Rowerek" } });
    for (const button of actionButtons()) expect(button).toHaveAccessibleDescription("Uzupełnij kategorię");

    await chooseStrollers();
    const [primary, draft] = actionButtons();
    expect(primary).toHaveAccessibleDescription("Oddasz za darmo: Rowerek");
    expect(draft).not.toHaveAttribute("aria-describedby");
    for (const button of actionButtons()) expect(button).not.toHaveAttribute("aria-disabled");

    fireEvent.click(modeButton("Zamienię"));
    expect(summary()).toHaveTextContent("Wymienisz na inną rzecz: Rowerek");
  });

  it("keeps the actions blocked without a place: empty picker, hint, and an error on a click", async () => {
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
    renderPage();
    const choose = await expectNoPlace();
    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "Rowerek" } });
    await chooseStrollers();

    for (const button of actionButtons()) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toHaveAccessibleDescription("Uzupełnij miejsce odbioru");
    }
    expect(screen.queryByText(PLACE_ERROR)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Wystaw" }));

    expect(screen.getByRole("alert")).toHaveTextContent(PLACE_ERROR);
    expect(choose).toHaveAccessibleDescription(PLACE_ERROR);

    fireEvent.click(choose);
    const sheet = screen.getByRole("dialog", { name: "Gdzie?" });
    expect(within(sheet).getByText(/Nie masz jeszcze zapisanych miejsc/)).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "+ Nowe miejsce" })).toBeInTheDocument();
    expect(peopleApi.getMyProfile).not.toHaveBeenCalled();
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();
  });

  it("keeps the typed draft and photos in the panel across an unmount and remount", async () => {
    const view = await fillForm();
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Mało używany" } });
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    expect(screen.getByRole("button", { name: "Usuń zdjęcie 1" })).toBeInTheDocument();

    view.unmount();
    expect(screen.queryByLabelText("Nazwa")).not.toBeInTheDocument();
    renderPage();

    expect(screen.getByLabelText("Nazwa")).toHaveValue("Rowerek");
    expect(screen.getByLabelText("Opis")).toHaveValue("Mało używany");
    expect(screen.getByRole("button", { name: "Usuń zdjęcie 1" })).toBeInTheDocument();
    await waitFor(() => expect(categoryTrigger()).toHaveTextContent("Wózki"));
    await expectPlace(KETY.label);
  });

  it("gives a kept draft photo a fresh, unrevoked preview when the page's effects re-run (back from /places/new)", async () => {
    panel.reset({ ...panel.get(), itemPhotos: [new File(["a"], "a.jpg", { type: "image/jpeg" })] });
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <ItemCreateView />
      </Activity>
    );
    const view = renderWithRoute(page("visible"), {
      url: "/add/product",
      pattern: "/add/product",
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(view.container.querySelector("img")).not.toBeNull());

    // Hiding runs the effect cleanups (revoking the previews) but keeps the state, as a remount in dev does.
    view.rerender(page("hidden"));
    view.rerender(page("visible"));

    await waitFor(() => {
      const src = view.container.querySelector("img")?.getAttribute("src");
      expect(src).toMatch(/^blob:preview-/);
      expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).not.toContain(src);
    });
  });

  it("clears the draft and photos after a successful create, before the item page shows", async () => {
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));

    fireEvent.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(screen.getByText("DRAFT NAME []")).toBeInTheDocument();
    expect(panel.get().itemDraft).toEqual(createEmptyItemQuickAddValue());
    expect(panel.get().itemPhotos).toEqual([]);
    expect(panel.get().refreshItems).toHaveBeenCalled();
  });

  it.each([
    [
      "the newest item's live place",
      [myItem("i1", KETY.id, "2026-10-01T10:00:00"), myItem("i2", POZNAN.id, "2026-10-02T10:00:00")],
      POZNAN.id,
    ],
    [
      "the newest live place, skipping a newer item whose place is gone",
      [myItem("i1", KETY.id, "2026-10-01T10:00:00"), myItem("i2", "loc-deleted", "2026-10-03T10:00:00")],
      KETY.id,
    ],
    ["nothing with several places and no located item", [myItem("i1", null, "2026-10-01T10:00:00")], null],
  ])("prefills %s", async (_label, items, expected) => {
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([KETY, POZNAN]);
    panel.reset({ ...panel.get(), items });
    renderPage();

    if (expected === null) {
      await expectNoPlace();
      await act(async () => {});
      expect(storedDraft().location_id).toBeNull();
    } else {
      await expectPlace(expected === KETY.id ? KETY.label : POZNAN.label);
      expect(storedDraft().location_id).toBe(expected);
    }
  });

  it("keeps the resumed draft and its place when /places/new hands back a cancelled (null) pick", async () => {
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([KETY, POZNAN]);
    panel.reset({
      ...panel.get(),
      items: [myItem("i1", KETY.id, "2026-10-01T10:00:00")],
      itemDraft: { ...createEmptyItemQuickAddValue(), name: "Rowerek", location_id: POZNAN.id },
    });
    renderWithRoute(<ItemCreateView />, {
      url: "/add/product",
      pattern: "/add/product",
      state: { pickedLocation: { picker: "item-create-place", locationId: null } },
      wrapper: createQueryWrapper(),
    });

    await expectPlace(POZNAN.label);
    expect(screen.getByLabelText("Nazwa")).toHaveValue("Rowerek");
    expect(storedDraft().location_id).toBe(POZNAN.id);
  });

  it("treats a resumed draft's deleted place as no place: inline error, no request", async () => {
    panel.reset({
      ...panel.get(),
      itemDraft: { ...createEmptyItemQuickAddValue(), name: "Rowerek", location_id: "loc-deleted" },
    });
    renderPage();
    const choose = await expectNoPlace();
    await chooseStrollers();

    for (const button of actionButtons()) expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Wystaw" }));

    expect(screen.getByRole("alert")).toHaveTextContent(PLACE_ERROR);
    expect(choose).toHaveAccessibleDescription(PLACE_ERROR);
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();
  });

  it("does not prefill over a resumed draft", async () => {
    panel.reset({ ...panel.get(), itemDraft: { ...createEmptyItemQuickAddValue(), name: "Rowerek" } });
    renderPage();

    await expectNoPlace();
    await act(async () => {});
    expect(storedDraft().location_id).toBeNull();
  });

  it("orders the page Zdjęcia, Nazwa, Opis, Kategoria, Stan, miejsce, tryb and saves the description to the product", async () => {
    vi.mocked(productsApi.updateProductDescription).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.updateProductDescription>>,
    );
    await fillForm();

    const fields = [
      screen.getByLabelText("Dodaj zdjęcia"),
      screen.getByLabelText("Nazwa"),
      screen.getByLabelText("Opis"),
      categoryTrigger(),
      screen.getByRole("button", { name: /^Stan/ }),
      placeChange(),
      modeButton("Oddam"),
    ];
    for (const [before, after] of fields.slice(0, -1).map((field, i) => [field, fields[i + 1]])) {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByText("Kupujący zobaczą tylko miejscowość.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "  Mało używany  " } });
    fireEvent.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(productsApi.updateProductDescription).toHaveBeenCalledWith(PRODUCT_ID, "Mało używany");
  });

  it.each([
    ["Oddam", "Wystaw", "GIFT"],
    ["Zamienię", "Wystaw", "SWAP"],
    ["Zamienię", DRAFT, null],
  ] as const)("%s + %s registers the item at its place with listing_mode %s, then uploads the photos", async (picked, label, mode) => {
    const photo = new File(["a"], "a.jpg", { type: "image/jpeg" });
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    await fillForm("  Rowerek  ");
    chooseCondition("Jak nowy");
    addPhoto(photo);
    fireEvent.click(modeButton(picked));

    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(productsApi.resolveProduct).toHaveBeenCalledWith({ name: "Rowerek", category_id: CAT_STROLLERS });
    expect(inventoriesApi.registerInventoryItem).toHaveBeenCalledWith({
      inventory_id: INVENTORY_ID,
      product_id: PRODUCT_ID,
      condition: "LIKE_NEW",
      location_id: KETY.id,
      listing_mode: mode,
    });
    expect(vi.mocked(productsApi.addProductPhoto).mock.calls).toEqual([[PRODUCT_ID, photo]]);
    const registerOrder = vi.mocked(inventoriesApi.registerInventoryItem).mock.invocationCallOrder[0];
    expect(registerOrder).toBeLessThan(vi.mocked(productsApi.addProductPhoto).mock.invocationCallOrder[0]);
    expect(listingApi.setItemListingPreference).not.toHaveBeenCalled();
  });

  it("skips an empty description", async () => {
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: DRAFT }));
    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(productsApi.updateProductDescription).not.toHaveBeenCalled();
    expect(getTestLocation()).toEqual({ pathname: `/ania/product/${NEW_ITEM_ID}`, search: "" });
  });

  it("still opens the new item when the description is refused, with a notice", async () => {
    vi.mocked(productsApi.updateProductDescription).mockRejectedValue(new ApiError(500, "Internal Server Error", {}));
    await fillForm();
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "Opis" } });
    fireEvent.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(getTestRouter().calls).toContainEqual(
      expect.objectContaining({ method: "replace", url: `/ania/product/${NEW_ITEM_ID}?descriptionFailed=1` }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("nie udało się zapisać opisu");
  });

  it("an empty gallery is one big add tile; a photo shows a tile with Usuń and the main add button", async () => {
    renderPage();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Usuń zdjęcie/ })).not.toBeInTheDocument();

    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    expect(screen.getByText("+ Dodaj zdjęcia")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Usuń zdjęcie 1" }));
    expect(screen.queryByRole("button", { name: "Usuń zdjęcie 1" })).not.toBeInTheDocument();
    expect(screen.queryByText("+ Dodaj zdjęcia")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Dodaj zdjęcia")).toBeEnabled();
  });

  it("shows a 409 verbatim and keeps the form data", async () => {
    vi.mocked(inventoriesApi.registerInventoryItem).mockRejectedValue(
      new ApiError(409, "Conflict", { status: 409, error: "Conflict", message: CONFLICT_MESSAGE }),
    );
    await fillForm();
    chooseCondition("Nowy");
    expect(screen.queryByRole("dialog", { name: "Stan rzeczy" })).not.toBeInTheDocument();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));

    fireEvent.click(screen.getByRole("button", { name: "Wystaw" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(CONFLICT_MESSAGE);
    expect(productsApi.addProductPhoto).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Nazwa")).toHaveValue("Rowerek");
    expect(screen.getByRole("button", { name: /^Stan/ })).toHaveTextContent("Nowy");
    expect(categoryTrigger()).toHaveTextContent("Wózki");
    expect(screen.getByRole("button", { name: "Usuń zdjęcie 1" })).toBeInTheDocument();
    for (const button of actionButtons()) expect(button).toBeEnabled();
  });

  it("sends no request when Enter submits the form from the name input", async () => {
    await fillForm();
    const name = screen.getByLabelText("Nazwa");

    fireEvent.keyDown(name, { key: "Enter" });
    fireEvent.submit(name.closest("form")!);

    expect(peopleApi.getMyProfile).not.toHaveBeenCalled();
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();
    expect(screen.queryByText(`ITEM PAGE ${NEW_ITEM_ID}`)).not.toBeInTheDocument();
  });

  it("falls back to a Polish message for an unexpected error", async () => {
    vi.mocked(inventoriesApi.registerInventoryItem).mockRejectedValue(new ApiError(500, "Server Error", null));
    await fillForm();

    fireEvent.click(modeButton("Zamienię"));
    fireEvent.click(screen.getByRole("button", { name: "Wystaw" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się dodać rzeczy. Spróbuj ponownie.");
  });

  it("still opens the new item when a photo is refused and tells how many failed", async () => {
    vi.mocked(productsApi.addProductPhoto)
      .mockRejectedValueOnce(new ApiError(409, "Conflict", { message: "Duplikat" }))
      .mockResolvedValueOnce({} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>);
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    addPhoto(new File(["b"], "b.png", { type: "image/png" }));

    fireEvent.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(productsApi.addProductPhoto).toHaveBeenCalledTimes(2);
    expect(getTestRouter().calls).toContainEqual(
      expect.objectContaining({ method: "replace", url: `/ania/product/${NEW_ITEM_ID}?photosFailed=1` }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("nie udało się dodać części zdjęć (1)");
  });

  it("rejects an unsupported photo with a message and keeps the list empty", async () => {
    renderPage();
    await act(async () => {});

    addPhoto(new File(["gif"], "a.gif", { type: "image/gif" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP");
    expect(screen.queryByRole("button", { name: "Usuń zdjęcie 1" })).not.toBeInTheDocument();
  });

  it("offers one mode group, Oddam / Zamienię / Za punkty with Oddam pressed, and one primary action", async () => {
    await fillForm();

    const group = screen.getByRole("group", { name: "Tryb oferty" });
    const modes = within(group).getAllByRole("button");
    expect(modes).toEqual(["Oddam", "Zamienię", "Za punkty"].map((name) => within(group).getByRole("button", { name })));
    expect(modeButton("Oddam")).toHaveAccessibleDescription("Za darmo");
    expect(modes.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    for (const button of modes) expect(button).toHaveAttribute("type", "button");
    // GIFT/SWAP keep the system valuation; no stepper.
    expect(await screen.findByText("40 pkt")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cena w punktach")).not.toBeInTheDocument();

    fireEvent.click(modeButton("Zamienię"));
    expect(modeButton("Zamienię")).toHaveAttribute("aria-pressed", "true");
    expect(modeButton("Oddam")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Wystaw" })).toBeInTheDocument();

    fireEvent.click(modeButton("Za punkty"));
    expect(await screen.findByRole("button", { name: "Wystaw za 40 pkt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wystaw" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: DRAFT })).toBeInTheDocument();
    expect(screen.getByLabelText("Cena w punktach")).toHaveValue("40");
    expect(screen.getByText("Dozwolone 20–60 pkt, co 10")).toBeInTheDocument();
    expect(screen.queryByText("Wycena systemu:")).not.toBeInTheDocument();
    expect(screen.getByText(PHOTO_HINT)).toBeInTheDocument();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    expect(screen.getByText("Do oferty za punkty potrzebne jest co najmniej jedno Twoje zdjęcie.")).toBeInTheDocument();
  });

  it("keeps the POINTS action aria-disabled without a photo, with the hint, and sends nothing", async () => {
    await fillForm();
    fireEvent.click(modeButton("Za punkty"));
    const action = await screen.findByRole("button", { name: "Wystaw za 40 pkt" });

    expect(action).toHaveAttribute("aria-disabled", "true");
    expect(action).toBeEnabled();
    expect(action).toHaveAccessibleDescription(PHOTO_SUMMARY);
    expect(screen.getByText(PHOTO_HINT)).toBeInTheDocument();
    fireEvent.click(action);
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();
    // The draft never needs a photo.
    expect(screen.getByRole("button", { name: DRAFT })).not.toHaveAttribute("aria-disabled");

    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    expect(action).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText(PHOTO_HINT)).not.toBeInTheDocument();
  });

  it("blocks the POINTS action while the typed price is invalid", async () => {
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    fireEvent.click(modeButton("Za punkty"));
    const price = await screen.findByLabelText("Cena w punktach");

    fireEvent.change(price, { target: { value: "55" } });

    const action = screen.getByRole("button", { name: "Wystaw za punkty" });
    expect(screen.getByRole("alert")).toHaveTextContent("Cena musi być od 20 do 60 pkt, co 10.");
    expect(action).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(action);
    expect(inventoriesApi.registerInventoryItem).not.toHaveBeenCalled();
  });

  it("lists for POINTS as a draft, then uploads the photos, then PUTs the POINTS preference with the price", async () => {
    const photo = new File(["a"], "a.jpg", { type: "image/jpeg" });
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    vi.mocked(listingApi.setItemListingPreference).mockResolvedValue(null);
    await fillForm();
    addPhoto(photo);
    fireEvent.click(modeButton("Za punkty"));
    fireEvent.click(await screen.findByRole("button", { name: "Podnieś o 10" }));

    fireEvent.click(screen.getByRole("button", { name: "Wystaw za 50 pkt" }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(inventoriesApi.registerInventoryItem).toHaveBeenCalledWith({
      inventory_id: INVENTORY_ID,
      product_id: PRODUCT_ID,
      condition: "GOOD",
      location_id: KETY.id,
      listing_mode: null,
    });
    expect(vi.mocked(productsApi.addProductPhoto).mock.calls).toEqual([[PRODUCT_ID, photo]]);
    expect(vi.mocked(listingApi.setItemListingPreference).mock.calls).toEqual([
      [NEW_ITEM_ID, "POINTS", undefined, 50],
    ]);
    const order = [
      vi.mocked(inventoriesApi.registerInventoryItem).mock.invocationCallOrder[0],
      vi.mocked(productsApi.addProductPhoto).mock.invocationCallOrder[0],
      vi.mocked(listingApi.setItemListingPreference).mock.invocationCallOrder[0],
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("after a failed PUT shows the server text and a retry repeats only the PUT for the same item", async () => {
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    vi.mocked(listingApi.setItemListingPreference)
      .mockRejectedValueOnce(new ApiError(409, "Conflict", { status: 409, error: "Conflict", message: LIMIT_MESSAGE }))
      .mockResolvedValueOnce(null);
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    fireEvent.click(modeButton("Za punkty"));

    fireEvent.click(await screen.findByRole("button", { name: "Wystaw za 40 pkt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(LIMIT_MESSAGE);
    expect(screen.queryByText(`ITEM PAGE ${NEW_ITEM_ID}`)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Wystaw za 40 pkt" }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(inventoriesApi.registerInventoryItem).toHaveBeenCalledTimes(1);
    expect(productsApi.resolveProduct).toHaveBeenCalledTimes(1);
    expect(productsApi.addProductPhoto).toHaveBeenCalledTimes(1);
    expect(vi.mocked(listingApi.setItemListingPreference).mock.calls).toEqual([
      [NEW_ITEM_ID, "POINTS", undefined, 40],
      [NEW_ITEM_ID, "POINTS", undefined, 40],
    ]);
  });
  it("after a failed PUT locks the place picker, and a remount retries only the PUT, then clears the kept item", async () => {
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    vi.mocked(listingApi.setItemListingPreference)
      .mockRejectedValueOnce(new ApiError(409, "Conflict", { status: 409, error: "Conflict", message: LIMIT_MESSAGE }))
      .mockResolvedValueOnce(null);
    const view = await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    fireEvent.click(modeButton("Za punkty"));
    fireEvent.click(await screen.findByRole("button", { name: "Wystaw za 40 pkt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(LIMIT_MESSAGE);

    expect(placeChange()).toBeDisabled();
    expect(screen.getByLabelText("Nazwa")).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Kategoria/ })).toBeDisabled();

    // As after a trip to /places/new and back: the view remounts on the kept draft.
    view.unmount();
    renderPage();
    fireEvent.click(modeButton("Za punkty"));
    fireEvent.click(await screen.findByRole("button", { name: "Wystaw za 40 pkt" }));

    expect(await screen.findByText(`ITEM PAGE ${NEW_ITEM_ID}`)).toBeInTheDocument();
    expect(inventoriesApi.registerInventoryItem).toHaveBeenCalledTimes(1);
    expect(productsApi.addProductPhoto).toHaveBeenCalledTimes(1);
    expect(vi.mocked(listingApi.setItemListingPreference).mock.calls).toEqual([
      [NEW_ITEM_ID, "POINTS", undefined, 40],
      [NEW_ITEM_ID, "POINTS", undefined, 40],
    ]);
    expect(panel.get().itemCreated).toBeNull();
  });

  it("unlocks the form when the retried PUT finds the kept item deleted (404)", async () => {
    vi.mocked(productsApi.addProductPhoto).mockResolvedValue(
      {} as Awaited<ReturnType<typeof productsApi.addProductPhoto>>,
    );
    vi.mocked(listingApi.setItemListingPreference)
      .mockRejectedValueOnce(new ApiError(409, "Conflict", { status: 409, error: "Conflict", message: LIMIT_MESSAGE }))
      .mockRejectedValueOnce(new ApiError(404, "Not Found", { status: 404, error: "Not Found", message: "Not found" }));
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    fireEvent.click(modeButton("Za punkty"));
    fireEvent.click(await screen.findByRole("button", { name: "Wystaw za 40 pkt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(LIMIT_MESSAGE);
    expect(placeChange()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Wystaw za 40 pkt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Ta rzecz została w międzyczasie usunięta");
    expect(panel.get().itemCreated).toBeNull();
    await waitFor(() => expect(placeChange()).not.toBeDisabled());
  });

  it("defaults the POINTS price to the suggestion fitted into a non-default config, with no error", async () => {
    vi.mocked(pointsApi.getItemPointsValue).mockResolvedValue({
      points_value: 40,
      price_min: 25,
      price_max: 50,
      price_step: 25,
    });
    await fillForm();
    addPhoto(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    fireEvent.click(modeButton("Za punkty"));

    expect(await screen.findByLabelText("Cena w punktach")).toHaveValue("50");
    expect(screen.getByRole("button", { name: "Wystaw za 50 pkt" })).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Cena musi być od 25 do 50 pkt, co 25.")).not.toBeInTheDocument();
  });
});
