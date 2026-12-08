import { Suspense } from "react";
import { Today } from "@/features/admin/Today";
import { PageSkeleton } from "@/features/admin/ui";

export const metadata = { title: "اليوم" };

export default function AdminHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Today />
    </Suspense>
  );
}
