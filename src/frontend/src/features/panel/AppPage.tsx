import type { ReactNode } from "react";
import { PhoneFrame } from "../../components/shared/PhoneFrame";
import { useAppPathname } from "../../routing/navigation";
import { ARCHIVE_PATH, BLOCKED_PATH, threadPath } from "../../routing/messagesPaths";
import { isFormScreenPath, matchPath, scenePath, viewPath } from "../../routing/paths";
import { EventFormSkeleton, ItemFormSkeleton, TermFormSkeleton, WantFormSkeleton } from "../add/AddFormSkeletons";
import { AddSkeleton } from "../add/AddSkeleton";
import { GroupsSkeleton } from "../groups/GroupsSkeleton";
import { HomeFeedSkeleton } from "../home/HomeSkeleton";
import { MeetingsSkeleton } from "../meetings/MeetingsSkeleton";
import { AppDataProvider } from "./AppDataContext";
import { useAppData } from "./appDataStore";
import { AppSkeleton } from "./AppSkeleton";
import { AppModals } from "./AppModals";

/* ------------------------------------------------------------------ */
/*  Panel — organizator/gość (port z pages/PanelOrganizatora.tsx +      */
/*  pages/PanelGoscia.tsx, jeden ekran sterowany realną rolą:            */
/*  obecność aktywnego Leadership = organizator, brak = gość).           */
/*                                                                       */
/*  Sekcje bez odpowiednika w modelu domenowym (tryb rzeczy             */
/*  oddam/zamienię)                                                     */
/*  są — jak w mocku (pages/SPEC.md §0/§3.5) — czysto lokalnym stanem     */
/*  (znikają po odświeżeniu, tak jak w prototypie).                      */
/*                                                                       */
/*  Struktura: stan/efekty/handlery → ./AppDataContext (useAppData);     */
/*  ramka = strona sekcji (children z app/(public)/(panel)) + <AppModals/> */
/*  (dolne menu → globalny PublicLayout). Typy/helpery →                 */
/*  utils/appHelpers, ikony → components/shared/appIcons,                */
/*  ToggleRow/HintCard/Field/ModalSheet → components/shared/appComponents.*/
/* ------------------------------------------------------------------ */

export function AppPage({ children }: { children: ReactNode }) {
  return (
    <AppDataProvider>
      <AppPageView>{children}</AppPageView>
    </AppDataProvider>
  );
}

/** The pages whose loading screen has their own shape, by path. */
const PAGE_SKELETONS: Record<string, ReactNode> = {
  [viewPath("home")]: <HomeFeedSkeleton />,
  [viewPath("add")]: <AddSkeleton />,
  [viewPath("add/product")]: <ItemFormSkeleton />,
  [viewPath("add/event")]: <EventFormSkeleton />,
  [viewPath("add/term")]: <TermFormSkeleton />,
  [viewPath("add/wanted")]: <WantFormSkeleton />,
  [viewPath("meetings")]: <MeetingsSkeleton />,
  [viewPath("groups")]: <GroupsSkeleton />,
};

function AppPageView({ children }: { children: ReactNode }) {
  const { loading, error, profile, toast } = useAppData();
  const pathname = useAppPathname();
  if (loading) {
    return (
      <PhoneFrame>
        <div className="flex-1 overflow-y-auto px-[18px] pb-6 pt-[18px]">
          {PAGE_SKELETONS[pathname] ?? <AppSkeleton />}
        </div>
      </PhoneFrame>
    );
  }

  if (error || !profile) {
    return (
      <PhoneFrame>
        <div className="flex flex-1 items-center justify-center text-ink-soft">
          {error ?? "Nie znaleziono profilu"}
        </div>
      </PhoneFrame>
    );
  }

  return (
    <PhoneFrame bare={matchPath(scenePath(":id"), pathname) !== null}>
      <PanelSection>{children}</PanelSection>

      <AppModals />

      {toast && (
        // Wraps within the 16 px gutter for long server messages; a pill
        // only fits one line, so longer text gets a rounded box.
        <div
          role="status"
          className={`fixed bottom-[86px] left-1/2 z-[120] w-max max-w-[calc(100%-32px)] -translate-x-1/2 bg-ink px-5 py-2.5 text-center text-sm font-semibold text-[#EAF2E9] shadow-lg ${
            toast.length > 40 ? "rounded-2xl" : "rounded-full"
          }`}
        >
          {toast}
        </div>
      )}
    </PhoneFrame>
  );
}

/** Every section in one padded scroller, but the chat thread (not the archive
 * or blocked-people lists beside it), which scrolls its own message list
 * above the composer, the scene editor
 * (`/scenes/new`, `/scenes/<id>`), whose plugin frame fills the height, and
 * the form screens, which pad themselves. */
function PanelSection({ children }: { children: ReactNode }) {
  const pathname = useAppPathname();
  const isMessagesList = pathname === ARCHIVE_PATH || pathname === BLOCKED_PATH;
  if (!isMessagesList && matchPath(threadPath(":conversationId"), pathname)) return children;
  if (matchPath(scenePath(":id"), pathname)) return <div className="flex min-h-0 flex-1 flex-col">{children}</div>;
  if (isFormScreenPath(pathname)) return <div className="flex flex-1 flex-col">{children}</div>;
  return <div className="flex-1 overflow-y-auto px-[18px] pb-6 pt-[18px]">{children}</div>;
}
