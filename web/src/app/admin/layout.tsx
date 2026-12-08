import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { getSessionProfile, STAFF_ROLES } from "@/lib/permissions";
import { DEFAULT_MODULES, navFor } from "@/features/admin/nav";
import { createClient } from "@/lib/supabase/server";
import { AdminShell } from "@/features/admin/Sidebar";
import { ROLE_LABEL } from "@/features/admin/labels";
import { signOutAction } from "@/features/admin/session-actions";
import { draftsChip } from "@/features/admin/drafts";

export const metadata: Metadata = {
  // Dashboard home-screen app (the public site has its own manifest).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "لوحة السلطان", statusBarStyle: "black" },
  title: { default: "لوحة الإدارة", template: "%s | لوحة الإدارة" },
  robots: { index: false, follow: false },
};

async function Chrome({ children }: { children: ReactNode }) {
  // UI only: each page re-checks the role server-side.
  await connection();
  const session = await getSessionProfile();
  if (!session || !STAFF_ROLES.includes(session.role)) {
    return (
      <main id="main" tabIndex={-1} className="adm-ui min-h-dvh bg-adm-ground px-4 py-6 text-adm-ink">
        {children}
      </main>
    );
  }
  // Enabled modules only hide nav entries (UX); on error fall back to the defaults.
  const sb = await createClient();
  const { data: enabled } = await sb.rpc("admin_enabled_modules");
  const canSite = session.role === "owner" || session.role === "admin";
  return (
    <AdminShell
      groups={navFor(session.role, enabled ?? DEFAULT_MODULES)}
      name={session.fullName ?? session.email ?? ""}
      roleLabel={`صلاحية: ${ROLE_LABEL[session.role]}`}
      signOut={signOutAction}
      drafts={canSite ? await draftsChip(sb) : null}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-adm-ground" aria-hidden="true" />}>
      <Chrome>{children}</Chrome>
    </Suspense>
  );
}
