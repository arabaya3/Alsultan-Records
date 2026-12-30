import type { AppRole } from "@/lib/permissions";

/** Operational sections the owner can switch on/off (app_settings.enabled_modules). */
export const MODULES = [
  "bookings",
  "customers",
  "calendar",
  "events",
  "media",
  "production",
  "reviews",
  "quotes",
  "contracts",
  "finance",
  "staff",
  "equipment",
  "support",
] as const;
export type ModuleKey = (typeof MODULES)[number];
export const DEFAULT_MODULES: ModuleKey[] = ["customers", "events", "calendar"];

/** module: shown only while that module is enabled (UX only — routes stay reachable).
 *  match: other path prefixes that mark this entry current (e.g. «الإعدادات» on its tab pages).
 *  staffLabel: the label a staff account sees (e.g. «مناسباتي»: staff see only their assigned events). */
export type NavItem = { href: string; label: string; roles: AppRole[]; module?: ModuleKey; match?: string[]; staffLabel?: string };
/** title "" = an untitled group (اليوم، الإعدادات). */
export type NavGroup = { title: string; items: NavItem[] };

const A: AppRole[] = ["owner", "admin"];
const S: AppRole[] = ["owner", "admin", "staff"];
const O: AppRole[] = ["owner"];

/** «الزبائن» (design handoff): customers, events, calendar. */
const CLIENTS: NavItem[] = [
  { href: "/admin/customers", label: "العملاء", roles: A, module: "customers" },
  { href: "/admin/events", label: "المناسبات", roles: S, module: "events", staffLabel: "مناسباتي" },
  { href: "/admin/calendar", label: "التقويم", roles: A, module: "calendar" },
];
/** «الإدارة»: optional modules, listed only while switched on. */
const MANAGE: NavItem[] = [
  { href: "/admin/bookings", label: "طلبات الحجز", roles: A, module: "bookings" },
  { href: "/admin/production", label: "الإنتاج والتسليم", roles: S, module: "production" },
  { href: "/admin/reviews", label: "التقييمات", roles: A, module: "reviews" },
  { href: "/admin/quotes", label: "عروض الأسعار", roles: A, module: "quotes" },
  { href: "/admin/contracts", label: "العقود", roles: A, module: "contracts" },
  { href: "/admin/finance", label: "المالية", roles: A, module: "finance" },
  { href: "/admin/staff", label: "الطاقم", roles: A, module: "staff" },
  { href: "/admin/equipment", label: "المعدات", roles: A, module: "equipment" },
  { href: "/admin/support", label: "الدعم", roles: A, module: "support" },
  // Not drawn (media is managed on the event page); kept so a switched-on module stays reachable from the menu.
  { href: "/admin/media", label: "الوسائط", roles: S, module: "media" },
];
const OPS = [...CLIENTS, ...MANAGE];

/** Labels for the «أقسام اللوحة» settings card. */
export const MODULE_LABEL = Object.fromEntries(OPS.filter((i) => i.module).map((i) => [i.module, i.label])) as Record<ModuleKey, string>;

/** Settings: one sidebar entry; its pages are tabs in one row (SettingsTabs), filtered by role like the menu. */
export const SETTINGS_TABS: NavItem[] = [
  { href: "/admin/content/identity", label: "هوية النشاط", roles: A },
  { href: "/admin/content/nav", label: "القائمة العلوية", roles: A },
  { href: "/admin/users", label: "المستخدمون", roles: O },
  { href: "/admin/settings/facebook", label: "فيسبوك", roles: O },
  { href: "/admin/backups", label: "النسخ الاحتياطي", roles: O },
  { href: "/admin/account", label: "حسابي", roles: S },
  { href: "/admin/settings", label: "أقسام اللوحة", roles: A },
];
const SETTINGS_PATHS = SETTINGS_TABS.map((t) => t.href).filter((h) => h !== "/admin/settings");

export const NAV: NavGroup[] = [
  { title: "", items: [{ href: "/admin", label: "اليوم", roles: S, match: ["/admin/overview"] }] },
  {
    title: "الموقع",
    items: [
      { href: "/admin/content/home", label: "الصفحة الرئيسية", roles: A, match: ["/admin/content/process"] },
      { href: "/admin/videos", label: "الفيديوهات", roles: A },
      { href: "/admin/albums", label: "الألبومات", roles: A },
      { href: "/admin/content/packages", label: "البكجات", roles: A },
      { href: "/admin/content/offers", label: "العروض", roles: A },
      { href: "/admin/content/announcements", label: "الإعلانات", roles: A },
      { href: "/admin/stats", label: "الإحصائيات", roles: A },
    ],
  },
  { title: "الزبائن", items: CLIENTS },
  { title: "الإدارة", items: MANAGE },
  {
    title: "",
    items: [
      { href: "/admin/settings", label: "الإعدادات", roles: A, match: SETTINGS_PATHS },
      // Staff have no settings page: their own account is their only setting.
      { href: "/admin/account", label: "حسابي", roles: ["staff"] },
    ],
  },
];

/** Role filter (unchanged rules) + enabled-module filter for operational items; staff see their own labels. */
export function navFor(role: AppRole, enabled: readonly string[] = DEFAULT_MODULES): NavGroup[] {
  return NAV.map((g) => ({
    ...g,
    items: g.items
      .filter((i) => i.roles.includes(role) && (!i.module || enabled.includes(i.module)))
      .map((i) => (role === "staff" && i.staffLabel ? { ...i, label: i.staffLabel } : i)),
  })).filter((g) => g.items.length);
}

/** The most specific nav entry matching a path (also its `match` prefixes); "" when none. */
export function activeHref(groups: NavGroup[], pathname: string): string {
  const hit = (href: string) => (pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)) ? href.length : 0);
  return (
    groups
      .flatMap((g) => g.items)
      .map((i) => ({ href: i.href, len: Math.max(hit(i.href), ...(i.match ?? []).map(hit)) }))
      .filter((x) => x.len > 0)
      .sort((a, b) => b.len - a.len)[0]?.href ?? ""
  );
}

/** Breadcrumb for the top bar: «الموقع ← الألبومات», plus the settings tab when inside settings. */
export function crumbFor(groups: NavGroup[], pathname: string): string {
  const href = activeHref(groups, pathname);
  if (!href) return "";
  const g = groups.find((x) => x.items.some((i) => i.href === href));
  const item = g?.items.find((i) => i.href === href);
  if (!item) return "";
  const parts = [g?.title, item.label].filter(Boolean) as string[];
  const tab = href === "/admin/settings" ? SETTINGS_TABS.find((t) => t.href !== "/admin/settings" && pathname.startsWith(t.href)) : null;
  if (tab) parts.push(tab.label);
  return parts.join(" ← ");
}
