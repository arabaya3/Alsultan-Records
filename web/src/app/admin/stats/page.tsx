import { Suspense } from "react";
import { PageSkeleton } from "@/features/admin/ui";
import { SiteStatsPage } from "@/features/site-stats/pages";

export const metadata = { title: "الإحصائيات" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SiteStatsPage />
    </Suspense>
  );
}
