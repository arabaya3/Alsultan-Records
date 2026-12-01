import Link from "next/link";
import type { ReactNode } from "react";
import { ALL_STAFF, guard } from "./guard";
import { SETTINGS_TABS } from "./nav";

/**
 * «الإعدادات» (design handoff): page title, one row of tabs (هوية النشاط، القائمة العلوية، المستخدمون، فيسبوك، النسخ
 * الاحتياطي، حسابي، أقسام اللوحة), then one card with the current section. Each tab is still its own page and URL
 * with its own role check; only the tabs the viewer's role may open are listed. With a single tab (staff: «حسابي»)
 * the row is not shown.
 */
export async function SettingsFrame({ current, title, lead, actions, children }: { current: string; title: string; lead?: ReactNode; /** Beside the section title (e.g. «إضافة مستخدم»). */ actions?: ReactNode; children: ReactNode }) {
  const session = await guard(ALL_STAFF);
  const tabs = session ? SETTINGS_TABS.filter((t) => t.roles.includes(session.role)) : [];
  const showTabs = tabs.length > 1;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] leading-[1.3] font-semibold">{showTabs ? "الإعدادات" : title}</h1>
      {showTabs ? (
        <nav aria-label="أقسام الإعدادات" data-testid="page-tabs" className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const on = t.href === current;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`inline-flex h-11 items-center rounded-full border px-4 no-underline transition-colors ${
                  on ? "border-adm-ink bg-adm-ink text-adm-ground" : "border-adm-ink/20 bg-transparent text-adm-ink hover:border-adm-ink/40"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
      <section
        aria-labelledby="settings-section-title"
        className="flex flex-col gap-3.5 rounded-adm-card border border-adm-ink/6 bg-adm-card p-5 shadow-adm-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="settings-section-title" className="text-[19px] font-semibold">
              {title}
            </h2>
            {lead ? <div className="text-[15px] text-adm-muted">{lead}</div> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {children}
      </section>
    </div>
  );
}
