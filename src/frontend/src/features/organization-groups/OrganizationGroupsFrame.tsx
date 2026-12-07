import type { ReactNode } from "react";
import { BlockSkeleton } from "../../components/shared/BlockSkeleton";
import { PageFrame } from "../../components/shared/PageFrame";

/** The page column of `/:slug/groups`, above the footer. */
export function OrganizationGroupsFrame({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col pb-6 lg:max-w-[760px]">{children}</div>
    </PageFrame>
  );
}

/** The group list while it loads (also the route's `loading.tsx`). */
export function OrganizationGroupsSkeleton() {
  return (
    <OrganizationGroupsFrame>
      <BlockSkeleton shape="rows" />
    </OrganizationGroupsFrame>
  );
}
