import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/States";
import { LoginForm, MfaForm } from "@/features/auth/components/AuthForms";
import { safeNext } from "@/features/auth/redirect";
import { getSessionProfile, STAFF_ROLES } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "تسجيل الدخول" };

const NOTICES: Record<string, string> = {
  disabled: "هذا الحساب موقوف. تواصل مع الاستوديو للمساعدة.",
  no_profile: "حسابك غير مكتمل الإعداد بعد. تواصل مع الاستوديو لتفعيله.",
  link:"تعذّر استخدام الرابط: ربما انتهت صلاحيته أو استُخدم من قبل، أو فُتح على جهاز أو متصفح غير الذي طُلب منه. اطلب رابطاً جديداً من هذا الجهاز، أو ادخل بكلمة المرور.",
};

async function LoginContent({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const next = one(sp.next);
  const step = one(sp.step);
  const session = await getSessionProfile();

  if (step === "mfa") {
    if (!session) redirect(`/login?next=${encodeURIComponent(safeNext(next, null))}`);
    // Nothing to step up: customers never need MFA, and an aal2 session is already verified.
    if (!STAFF_ROLES.includes(session.role)) redirect(safeNext(next, "customer"));
    if (session.aal === "aal2") redirect(safeNext(next, "staff"));
    const supabase = await createClient();
    const { data } = await supabase.auth.mfa.listFactors();
    return (
      <>
        <div>
          <h1 className="text-[28px] leading-[1.3] font-semibold">رمز التحقق</h1>
          <p className="text-adm-muted">افتح تطبيق التحقق على جوالك واكتب الرمز المكوّن من 6 أرقام. هذه الخطوة لفريق الاستوديو فقط.</p>
        </div>
        <MfaForm next={safeNext(next, "staff")} hasFactor={Boolean(data?.totp?.length)} />
      </>
    );
  }

  if (session) redirect(safeNext(next, STAFF_ROLES.includes(session.role) ? "staff" : "customer"));

  const notice = NOTICES[one(sp.error)];
  return (
    <>
      <div>
        <h1 className="text-[28px] leading-[1.3] font-semibold">تسجيل الدخول</h1>
        <p className="text-adm-muted">ادخل بالبريد الإلكتروني الذي سجّلناه لك في الاستوديو.</p>
      </div>
      {one(sp.signed_out) ? (
        <p role="status" className="rounded-adm bg-adm-hidden-bg px-3.5 py-3">
          تم تسجيل خروجك بأمان.
        </p>
      ) : null}
      {notice ? (
        <p role="alert" className="rounded-adm bg-adm-danger-bg px-3.5 py-3 text-adm-danger-text">
          {notice}
        </p>
      ) : null}
      <LoginForm next={next.startsWith("/") && !next.startsWith("//") ? next : ""} />
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="grid gap-5">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      }
    >
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}
