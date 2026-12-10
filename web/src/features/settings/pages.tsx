import { SettingsFrame } from "@/features/admin/SettingsTabs";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_ROLES, Forbidden, guard } from "@/features/admin/guard";
import { ActionForm } from "@/features/admin/ActionForm";
import { Card, LoadError } from "@/features/admin/ui";
import { MODULE_LABEL, MODULES } from "@/features/admin/nav";
import { saveAppSettings, saveEnabledModules } from "./actions";

export async function SettingsPage() {
  const session = await guard(ADMIN_ROLES);
  if (!session) return <Forbidden />;
  const isOwner = session.role === "owner";
  const sb = await createClient();
  // Studio details live in their own tab («بيانات النشاط والشعار»); this page holds the panel settings only.
  const app = isOwner
    ? await sb.from("app_settings").select("require_staff_mfa, turnstile_enabled, enabled_modules, album_people_auto").eq("id", 1).maybeSingle()
    : { data: null, error: null };
  if (app.error) return <LoadError what="الإعدادات" />;
  return (
    <>
      <SettingsFrame current="/admin/settings" title="القائمة والأقسام" lead="أمان الدخول والأقسام التي تظهر في قائمة لوحة التحكم.">
      <div className="grid gap-4 lg:grid-cols-2">
        {!isOwner ? (
          <Card title="إعدادات النظام">
            <p className="text-sm text-adm-muted">أمان الدخول والأقسام المفعّلة وفيسبوك والنسخ الاحتياطي يعدّلها المالك فقط. بيانات النشاط والشعار وحسابك في التبويبات فوق.</p>
          </Card>
        ) : null}
        {isOwner && app.data ? (
          <Card title="إعدادات النظام (المالك فقط)">
            <ActionForm action={saveAppSettings} submitLabel="حفظ الإعدادات" confirm={{ title: "حفظ إعدادات النظام؟", body: "تؤثر على أمان الدخول لكل المستخدمين، وعلى تجميع صور الأشخاص في الألبومات الجديدة." }}>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="require_staff_mfa" defaultChecked={app.data.require_staff_mfa} /> إلزام الطاقم والإدارة بالتحقق بخطوتين</label>
              <div data-testid="album-people-auto-setting">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="album_people_auto" aria-describedby="album-people-auto-why" defaultChecked={app.data.album_people_auto} /> تجميع صور الأشخاص ونشرها تلقائياً في الألبومات الجديدة
                </label>
                <p id="album-people-auto-why" className="ms-6 mt-1 text-[13px] text-adm-muted">
                  عند التفعيل: كل ألبوم جديد تُحلَّل صوره بعد الرفع، وتُجمع حسب الوجه، ويظهر تبويب «الأشخاص» للزوار بلا أسماء ومن دون مراجعة. تفعيلك هنا إقرار بأن أصحاب المناسبات يوافقون على ذلك. يمكنك دائماً إخفاء مجموعة أو إيقاف «الأشخاص» لألبوم بعينه من صفحته. الألبومات الحالية لا تتغير: فعّلها من صفحة «الأشخاص» لكل ألبوم.
                </p>
              </div>
              {/* Shown disabled with its reason: the server's Turnstile keys decide the protection, not this switch. Not submitted, not overwritten. */}
              <div data-testid="turnstile-setting">
                <label className="flex items-center gap-2 text-sm text-adm-muted">
                  <input type="checkbox" disabled aria-describedby="turnstile-setting-why" defaultChecked={app.data.turnstile_enabled} /> حماية النماذج العامة من الرسائل الآلية
                </label>
                <p id="turnstile-setting-why" className="ms-6 mt-1 text-[13px] text-adm-muted">
                  هذا الخيار ما بيغيّر شي حالياً: حماية النماذج بتشتغل تلقائياً لما تنضاف مفاتيح Turnstile للخادم، وبدونها النماذج العامة موقّفة.
                </p>
              </div>
            </ActionForm>
          </Card>
        ) : null}
        {isOwner && app.data ? (
          <Card title="الأقسام المفعّلة">
            <ActionForm action={saveEnabledModules} submitLabel="حفظ الأقسام">
              <p className="text-sm text-adm-muted">
                الأقسام غير المفعّلة بتختفي من القائمة بس؛ بياناتها بتضل محفوظة وبترجع لما تفعّلها.
              </p>
              <fieldset data-testid="enabled-modules">
                <legend className="sr-only">الأقسام المفعّلة في «شغل المناسبات»</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {MODULES.map((m) => (
                    <label key={m} className="flex min-h-10 items-center gap-2 text-sm">
                      <input type="checkbox" name="modules" value={m} defaultChecked={(app.data?.enabled_modules ?? []).includes(m)} /> {MODULE_LABEL[m]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </Card>
        ) : null}
      </div>
      </SettingsFrame>
    </>
  );
}
