import { Suspense } from "react";
import { AlbumPeoplePage } from "@/features/album-people/pages";
import { PageSkeleton } from "@/features/admin/ui";
import { type IdParams, type SP } from "@/features/admin/query";

export const metadata = { title: "الأشخاص في الألبوم" };
// «ابدأ التحليل / أعد المحاولة» continue the face worker after the response (next/server after()).
export const maxDuration = 60;

export default function Page({ params, searchParams }: { params: IdParams; searchParams: SP }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AlbumPeoplePage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
