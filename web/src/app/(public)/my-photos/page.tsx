import { PageHead } from "@/components/ui/PageHead";
import { MyPhotos } from "@/components/media/gallery/MyPhotos";
import { pageMetadata } from "@/features/public-content/seo";

export const metadata = pageMetadata({
  title: "شاهد كل صورك",
  description: "صوّر وجهك سيلفي واحد ونلاقيلك صورك بكل ألبومات ستوديو وتسجيلات السلطان المنشورة.",
  path: "/my-photos",
});

/** «شاهد كل صورك» (owner 2026-12-31): one selfie → the visitor's photos across every published album (features/selfie-search). */
export default function MyPhotosPage() {
  return (
    <>
      <PageHead
        title="شاهد كل صورك"
        lead="صوّر سيلفي واحد ونلاقيلك صورك بكل ألبوماتنا المنشورة. صورتك بتنستعمل للبحث بس وما بنحفظها."
        back={{ href: "/work?tab=photos", label: "ألبومات الصور" }}
      />
      <section aria-label="صورك" className="mx-auto max-w-[1280px] px-5 pb-14 lg:px-10 lg:pb-[140px]">
        <MyPhotos />
      </section>
    </>
  );
}
