"use client";

import { AuthGuard } from "../../auth/AuthGuard";
import { AdminHomeRedirect } from "../../features/admin/AdminHomeRedirect";
import { ClientOnly } from "../../routing/ClientOnly";

/** Outside `admin/(shell)`, so it brings its own client-only auth gate. */
export default function Page() {
  return (
    <ClientOnly>
      <AuthGuard>
        <AdminHomeRedirect />
      </AuthGuard>
    </ClientOnly>
  );
}
