import Link from "next/link";
import { AboutImage, Stats, type HomeStat } from "@/components/home/HomeV2";
import { PageHead } from "@/components/ui/PageHead";
import { heroCounter, heroCounterLabel } from "@/features/public-content/hero-counters";
import { getBusinessSettings, getHeroMediaCounts } from "@/features/public-content/queries";
import { pageMetadata } from "@/features/public-content/seo";
import { SITE_NAME_AR } from "@/features/public-content/site";

export const metadata = pageMetadata({
  title: "من نحن",
  description: "ستوديو وتسجيلات السلطان من ميثلون – جنين: تصوير وأفلام أعراس ومناسبات وDJ.",
  path: "/about",
});

const INTRO = "نحن ستوديو تصوير وتسجيلات نشتغل على الأعراس والخطوبات والمناسبات. نوثّق اليوم بالصورة والفيديو، ونرافق السهرة بالصوت والـDJ.";
const BODY = [
  "نحب أن نفهم مناسبتك قبل يومها: مين أهم الناس، شو اللحظات اللي ما بدك تفوتك، وكيف بدك تتذكر اليوم. وعلى هذا الأساس نرتّب التغطية.",
  "نخدم العرسان والعائلات وكل من عنده مناسبة، ومن خدماتنا أيضاً جلسات تصوير مخصصة للنساء بطاقم مناسب لذلك عند الطلب.",
] as const;
const CREW = ["طاقم نسائي مختص بالتصوير لحفلات النساء", "طاقم شباب مختص"];
const OFFER = ["تصوير فوتوغرافي", "أفلام أعراس", "DJ"];

/**
 * About, redesign v2: label, H1 «من نحن.», lead; stone area 5fr/6fr — the sticky illustrative image with corner marks
 * (owner-approved) | Amiri intro, two paragraphs, counters + crew lines, «ما نقدّمه», «شاهد أعمالنا» and «البكجات ←».
 * Counters: the owner's starting numbers that grow with published items (same as the home page).
 */
export default async function AboutPage() {
  const [settings, heroCounts] = await Promise.all([getBusinessSettings(), getHeroMediaCounts()]);
  const s = settings.status === "ok" ? settings.data : null;
  const counts = heroCounts.status === "ok" ? heroCounts.data : null;
  const stats: HomeStat[] = [
    { key: "photos", value: heroCounter(s?.hero_stat_photos ?? null, s?.hero_stat_photos_since ?? null, counts?.photos ?? null), label: "صورة وثقناها" },
    { key: "videos", value: heroCounter(s?.hero_stat_videos ?? null, s?.hero_stat_videos_since ?? null, counts?.videos ?? null), label: "فيديو من مناسباتكم" },
  ].flatMap((x) => (x.value == null ? [] : [{ key: x.key, value: heroCounterLabel(x.value), label: x.label }]));
  return (
    <>
      <PageHead label={SITE_NAME_AR} title="من نحن." lead="ستوديو وتسجيلات السلطان، من ميثلون – جنين." />
      <section data-tone="ivory" className="bg-stone text-deep-ink">
        <div className="mx-auto grid max-w-[1280px] items-start gap-6 px-5 pb-14 lg:grid-cols-[5fr_6fr] lg:gap-[110px] lg:px-10 lg:pt-24 lg:pb-[140px]">
          <div>
            <div className="hidden lg:block">
              <AboutImage sticky />
            </div>
            <div className="lg:hidden">
              <AboutImage ratio="1/1" position="center 40%" />
            </div>
          </div>
          <div className="flex flex-col gap-4 lg:gap-7">
            <p data-reveal="up" className="m-0 text-[17px] leading-[1.85] lg:font-amiri lg:text-[34px] lg:leading-[1.6]">
              {INTRO}
            </p>
            {BODY.map((p, i) => (
              <p key={p} data-reveal="up" className={`m-0 text-[17px] leading-[1.85] lg:text-xl ${i === 1 ? "hidden lg:block" : ""}`}>
                {p}
              </p>
            ))}
            <div data-reveal="up" className="hidden items-center gap-14 border-y border-[rgb(22_27_41/0.18)] py-7 lg:flex">
              <Stats stats={stats} size="lg" />
              <div className="flex-1" />
              <div className="flex max-w-[260px] flex-col gap-1.5 text-[17px] font-medium">
                {CREW.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
            </div>
            <div data-reveal="up">
              <h2 className="m-0 font-sans text-[15px] font-normal text-stone-muted max-lg:mt-4 max-lg:font-amiri max-lg:text-2xl max-lg:font-bold max-lg:text-deep-ink">ما نقدّمه</h2>
              <ul className="m-0 mt-2 hidden list-none gap-10 p-0 font-amiri text-[32px] font-bold lg:flex">
                {OFFER.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <ul className="m-0 mt-2 list-none p-0 font-amiri text-xl font-bold lg:hidden">
                {OFFER.map((x, i) => (
                  <li key={x} className={`border-t border-[rgb(20_26_40/0.18)] py-3.5 ${i === OFFER.length - 1 ? "border-b" : ""}`}>
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-2 flex flex-col gap-7 lg:flex-row">
              <Link href="/work" className="flex h-[52px] items-center justify-center rounded-[2px] bg-deep-ink px-7 font-medium text-stone no-underline hover:text-stone">
                شاهد أعمالنا
              </Link>
              <Link href="/packages" className="hidden h-[52px] items-center font-medium text-gold-deep no-underline lg:flex">
                البكجات ←
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
