import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { SettingsFrame } from "@/features/admin/SettingsTabs";
import { Badge, inputCls } from "@/features/admin/ui";
import { EVENT_STATUS } from "@/features/admin/labels";
import { addOptionForm, moveOption, renameOption, setOptionActive } from "./actions";
import { BASE_STATUSES, LIST_META, sortRows, type ListKey, type OptionRow } from "./lists";
import { loadLists } from "./queries";

const ORDER: ListKey[] = ["city", "event_type", "event_status", "equipment"];

/**
 * «القوائم» (settings, admin): the pick lists of the event and customer forms. Add, rename, reorder (up/down),
 * delete (= hide: events that use the value keep it) and bring back. The five base statuses can be renamed,
 * reordered and hidden; every custom status counts as one of them.
 */
export async function OptionListsPage() {
  if (!(await guard(ADMIN_ROLES))) return <Forbidden />;
  const lists = await loadLists();
  return (
    <SettingsFrame
      current="/admin/settings/lists"
      title="القوائم"
      lead="خيارات «المدينة» و«النوع» و«الحالة» و«المعدات» في نماذج المناسبات والعملاء. الحذف يخفي الخيار فقط: المناسبات التي تستخدمه تبقى كما هي."
    >
      {ORDER.map((k) => (
        <ListSection key={k} listKey={k} rows={sortRows(lists[k]).filter((r) => !r.id.startsWith("fallback-"))} />
      ))}
    </SettingsFrame>
  );
}

function ListSection({ listKey, rows }: { listKey: ListKey; rows: OptionRow[] }) {
  const meta = LIST_META[listKey];
  const active = rows.filter((r) => r.active).length;
  return (
    <details className="rounded-adm border border-adm-ink/10 p-3" data-testid={`list-${listKey}`} open={listKey !== "city"}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        {meta.title} <span className="text-[15px] font-normal text-adm-muted">({active})</span>
      </summary>
      <ul className="mt-2 flex flex-col divide-y divide-adm-ink/6">
        {rows.map((r, i) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
            <ActionForm action={renameOption} submitLabel="حفظ" kind="ghost" inline className="min-w-0 flex-1">
              <input type="hidden" name="id" value={r.id} />
              <input name="label" defaultValue={r.label} required maxLength={120} aria-label={`اسم «${r.label}»`} className={`${inputCls} min-w-0 flex-1`} />
            </ActionForm>
            {r.grp ? <span className="text-[13px] text-adm-muted">{r.grp}</span> : null}
            {listKey === "event_status" && r.base_status ? (
              <Badge>{r.value === r.base_status ? "مرحلة أساسية" : `تُحسب: ${EVENT_STATUS[r.base_status]}`}</Badge>
            ) : null}
            {!r.active ? <Badge tone="danger">محذوف</Badge> : null}
            <ActionForm action={moveOption} submitLabel="↑" kind="ghost" inline disabled={i === 0}>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="dir" value="up" />
              <span className="sr-only">{`تحريك «${r.label}» للأعلى`}</span>
            </ActionForm>
            <ActionForm action={moveOption} submitLabel="↓" kind="ghost" inline disabled={i === rows.length - 1}>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="dir" value="down" />
              <span className="sr-only">{`تحريك «${r.label}» للأسفل`}</span>
            </ActionForm>
            <ActionForm
              action={setOptionActive}
              submitLabel={r.active ? "حذف" : "إظهار"}
              kind={r.active ? "danger" : "ghost"}
              inline
              confirm={r.active ? { title: `حذف «${r.label}» من القائمة؟`, body: "لن يظهر في الاختيارات بعد الآن. المناسبات والعملاء الذين يستخدمونه يبقون كما هم، ويمكنك إظهاره لاحقاً.", confirmLabel: "حذف" } : undefined}
            >
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="active" value={r.active ? "0" : "1"} />
            </ActionForm>
          </li>
        ))}
      </ul>
      <ActionForm action={addOptionForm} submitLabel="إضافة" kind="secondary" inline resetOnSuccess className="mt-3">
        <input type="hidden" name="list_key" value={listKey} />
        <input name="label" required maxLength={120} placeholder={meta.add.replace(/^\+\s*/, "").replace("…", "")} aria-label={meta.add.replace(/^\+\s*/, "").replace("…", "")} className={`${inputCls} min-w-0 flex-1`} />
        {listKey === "event_status" ? (
          <select name="base_status" defaultValue="planned" aria-label="تُحسب كمرحلة" className={inputCls}>
            {BASE_STATUSES.map((s) => <option key={s} value={s}>{`تُحسب: ${EVENT_STATUS[s]}`}</option>)}
          </select>
        ) : null}
      </ActionForm>
    </details>
  );
}
