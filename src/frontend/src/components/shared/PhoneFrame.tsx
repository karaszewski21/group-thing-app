import type { ReactNode } from "react";

/**
 * Shared "phone" chrome for the new Tailwind pages (Panel, Inventory) —
 * Tailwind port of pages/PanelGoscia.tsx's `.org-stage`/`.org-phone` pattern:
 * fills the space between PublicLayout's top and bottom bars below 520px,
 * a floating rounded "device" with a solid dark bezel ring above it.
 * `min-h-0` lets a viewport-tall layout (a chat thread) bound it, so the
 * content scrolls inside instead of pushing the bottom bar off screen.
 * `bare` drops the stage and the device look.
 */
export function PhoneFrame({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  // A full-width tool page (the scene editor) lays itself out on a computer.
  if (bare) return <div className="flex min-h-0 flex-1 flex-col bg-cream font-sans text-ink">{children}</div>;
  return (
    <div className="flex min-h-0 flex-1 justify-center bg-stage font-sans text-ink min-[520px]:bg-stage-wide min-[520px]:p-6">
      <div className="flex w-full flex-col bg-cream min-[520px]:my-2 min-[520px]:overflow-hidden">
        {children}
      </div>
    </div>
  );
}
