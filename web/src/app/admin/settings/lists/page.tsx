import { Suspense } from "react";
import { OptionListsPage } from "@/features/options/pages";
import { PageSkeleton } from "@/features/admin/ui";

export const metadata = { title: "القوائم" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OptionListsPage />
    </Suspense>
  );
}
