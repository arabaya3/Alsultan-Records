import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/States";
import { ResetPasswordForm } from "@/features/auth/components/AuthForms";
import { getSessionProfile } from "@/lib/permissions";

export const metadata: Metadata = { title: "تعيين كلمة مرور جديدة" };

async function ResetContent() {
  await connection();
  const session = await getSessionProfile();
  if (!session)
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-adm bg-adm-danger-bg px-3.5 py-3 text-adm-danger-text">
        <p>انتهت صلاحية رابط إعادة التعيين أو لم يعد صالحاً.</p>
        <Link href="/login" className="w-fit font-semibold text-adm-gold-deep underline">
          اطلب رابطاً جديداً من صفحة الدخول
        </Link>
      </div>
    );
  return <ResetPasswordForm />;
}

export default function ResetPage() {
  return (
    <>
      <div>
        <h1 className="text-[28px] leading-[1.3] font-semibold">كلمة مرور جديدة</h1>
        <p className="text-adm-muted">اختر كلمة مرور لا تقل عن 10 أحرف، ولا تستعملها في موقع آخر.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <ResetContent />
      </Suspense>
    </>
  );
}
