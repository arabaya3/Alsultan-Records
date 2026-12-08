import { Suspense } from "react";
import { Today } from "@/features/admin/Today";
import { PageSkeleton } from "@/features/admin/ui";

// Old address of the dashboard home: same «اليوم» page (links and bookmarks keep working).
export const metadata = { title: "اليوم" };

export default function OverviewPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Today />
    </Suspense>
  );
}
