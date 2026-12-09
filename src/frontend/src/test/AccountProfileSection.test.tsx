import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyProfileResponse } from "../api/people";
import type { MyOrganizationResponse } from "../api/organizations";
import { AccountProfileSection } from "../features/account/AccountProfileSection";
import { renderWithRoute } from "./renderWithRoute";

interface AppDataFixture {
  profile: Pick<MyProfileResponse, "party_id" | "display_name" | "bio">;
  organizationSlug: string | null;
}

const appData = vi.hoisted(
  (): AppDataFixture => ({
    profile: { party_id: "p-1", display_name: "Anna Nowak", bio: "Oddaję zabawki" },
    organizationSlug: null,
  }),
);
const updateDetails = vi.hoisted(() => vi.fn<(request: { display_name: string; bio: string | null }) => Promise<void>>());
const reloadPanel = vi.hoisted(() => vi.fn());
const organization = vi.hoisted(() => ({ data: null as Pick<MyOrganizationResponse, "id" | "name" | "slug"> | null }));
const updateOrganization = vi.hoisted(() => vi.fn<(id: string, request: { name: string }) => Promise<void>>());

vi.mock("../features/panel/appDataStore", () => ({
  useAppData: () => appData,
  usePanelReload: () => reloadPanel,
}));
vi.mock("../hooks/useMyOrganization", () => ({ useMyOrganization: () => organization }));
vi.mock("../hooks/useUpdateMyProfile", () => ({ useUpdateMyProfile: () => ({ updateDetails }) }));
vi.mock("../hooks/useUpdateOrganization", () => ({ useUpdateOrganization: () => ({ update: updateOrganization }) }));

describe("AccountProfileSection", () => {
  beforeEach(() => {
    updateDetails.mockReset();
    reloadPanel.mockReset();
    updateOrganization.mockReset();
    appData.organizationSlug = null;
    organization.data = null;
  });

  it("without an Organization links the own profile and, in a card of its own, founding one", () => {
    renderWithRoute(<AccountProfileSection />, { url: "/account" });

    const section = screen.getByRole("region", { name: "Profil" });
    expect(within(section).getByRole("link", { name: "Mój profil: Anna Nowak" })).toHaveAttribute("href", "/p-1");
    const invite = within(section).getByRole("region", { name: "Prowadzisz zajęcia, klub albo grupę?" });
    expect(within(invite).getByRole("link", { name: "Załóż organizację" })).toHaveAttribute("href", "/organization");
    expect(within(section).queryByRole("button", { name: /Twoje imię i nazwisko/ })).not.toBeInTheDocument();
    expect(within(section).queryByRole("link", { name: /Statystyki organizacji/ })).not.toBeInTheDocument();
  });

  it("with an Organization shows its page, its statistics, its name and the person's name in one card, without Zmień design", () => {
    appData.organizationSlug = "muzyczne-skrzaty";
    organization.data = { id: "org-1", name: "Muzyczne Skrzaty", slug: "muzyczne-skrzaty" };
    renderWithRoute(<AccountProfileSection />, { url: "/account" });

    const section = screen.getByRole("region", { name: "Profil" });
    expect(within(section).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/muzyczne-skrzaty",
      "/organization/stats",
    ]);
    expect(within(section).getByRole("link", { name: /Muzyczne Skrzaty/ })).toHaveTextContent("Moja organizacja · zobacz stronę");
    expect(within(section).getByRole("link", { name: /Statystyki organizacji/ })).toHaveTextContent(
      "Uczestnicy i rzeczy z Twoich spotkań",
    );
    expect(within(section).queryByText("Zmień design")).not.toBeInTheDocument();
    expect(within(section).getByRole("button", { name: /Nazwa organizacji/ })).toHaveTextContent("Muzyczne Skrzaty");
    expect(within(section).getByRole("button", { name: /Twoje imię i nazwisko/ })).toHaveTextContent("Anna Nowak");
  });

  it("renames the Organization in its sheet", async () => {
    appData.organizationSlug = "muzyczne-skrzaty";
    organization.data = { id: "org-1", name: "Muzyczne Skrzaty", slug: "muzyczne-skrzaty" };
    updateOrganization.mockResolvedValue();
    renderWithRoute(<AccountProfileSection />, { url: "/account" });

    fireEvent.click(screen.getByRole("button", { name: /Nazwa organizacji/ }));
    const sheet = screen.getByRole("dialog", { name: "Nazwa organizacji" });
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Nazwa organizacji" }), {
      target: { value: " Wesołe Nutki " },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nazwa organizacji" })).not.toBeInTheDocument());
    expect(updateOrganization).toHaveBeenCalledWith("org-1", { name: "Wesołe Nutki" });
  });

  it("saves a new name with the stored bio and re-reads the panel", async () => {
    appData.organizationSlug = "muzyczne-skrzaty";
    updateDetails.mockResolvedValue();
    renderWithRoute(<AccountProfileSection />, { url: "/account" });

    fireEvent.click(screen.getByRole("button", { name: /Twoje imię i nazwisko/ }));
    const sheet = screen.getByRole("dialog", { name: "Imię i nazwisko" });
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Imię i nazwisko" }), {
      target: { value: "  Anna Kowalska " },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Imię i nazwisko" })).not.toBeInTheDocument());
    expect(updateDetails).toHaveBeenCalledWith({ display_name: "Anna Kowalska", bio: "Oddaję zabawki" });
    expect(reloadPanel).toHaveBeenCalledOnce();
  });

  it("keeps the sheet open with the Polish error when saving fails", async () => {
    appData.organizationSlug = "muzyczne-skrzaty";
    updateDetails.mockRejectedValue(new Error("Nie udało się zapisać. Spróbuj ponownie."));
    renderWithRoute(<AccountProfileSection />, { url: "/account" });

    fireEvent.click(screen.getByRole("button", { name: /Twoje imię i nazwisko/ }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać. Spróbuj ponownie.");
    expect(screen.getByRole("dialog", { name: "Imię i nazwisko" })).toBeInTheDocument();
    expect(reloadPanel).not.toHaveBeenCalled();
  });
});
