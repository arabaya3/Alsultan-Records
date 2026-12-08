import { ActionForm } from "@/features/admin/ActionForm";
import { discardHomeDraft, publishHomeDraft } from "../actions";
import { cms } from "../db";

/**
 * Home editor draft bar (design handoff): while the home page has unpublished edits, say so and offer
 * «انشر التعديلات» / «تراجع عن التعديلات». Without a draft it says the visitors see what is shown.
 */
export async function HomeDraftBar() {
  const sb = await cms();
  const { count, error } = await sb.from("home_drafts").select("key", { count: "exact", head: true });
  if (error) return null;
  if (!count) {
    return (
      <p className="mb-4 rounded-adm bg-adm-pub-bg px-4 py-3 text-sm text-adm-pub" data-testid="home-draft-none">
        كل ما تراه هنا منشور. أي تعديل تحفظه يبقى مسودة حتى تضغط «انشر التعديلات».
      </p>
    );
  }
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-adm-card border border-adm-gold/50 bg-adm-draft-bg px-4 py-3" data-testid="home-draft-bar">
      <p className="min-w-0 flex-1 font-medium">لديك تعديلات لم تُنشر بعد. الزوار يرون الصفحة كما كانت حتى تنشرها.</p>
      <ActionForm
        action={discardHomeDraft}
        submitLabel="تراجع عن التعديلات"
        kind="ghost"
        inline
        testId="home-draft-discard"
        confirm={{ title: "التراجع عن كل التعديلات؟", body: "تُحذف المسودة وتبقى الصفحة كما يراها الزوار الآن.", confirmLabel: "تراجع عن التعديلات" }}
      />
      <ActionForm
        action={publishHomeDraft}
        submitLabel="انشر التعديلات"
        kind="primary"
        inline
        testId="home-draft-publish"
        confirm={{ title: "نشر التعديلات؟", body: "تظهر كل التعديلات المحفوظة للزوار فوراً.", confirmLabel: "انشر" }}
      />
    </div>
  );
}
