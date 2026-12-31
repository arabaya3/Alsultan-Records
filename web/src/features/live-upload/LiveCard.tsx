import type { ReactNode } from "react";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, Card, DL, Field, inputCls, Notice } from "@/features/admin/ui";
import { siteUrl } from "@/features/public-content/site";
import { setLiveFolder, setLiveMode } from "./actions";
import { LiveCounter, QrActions } from "./LiveClient";
import { qrSvg } from "./qr";
import { liveQrUrl } from "./rules";

export type LiveAlbum = { id: string; slug: string; is_published: boolean; live_mode: boolean; live_token: string | null; live_folder: string | null; locked: boolean };

/** Camera connection details come from the server's env (set by ops). The SFTP password is never shown here. */
function sftpEnv() {
  const host = process.env.LIVE_SFTP_HOST?.trim() || null;
  const port = process.env.LIVE_SFTP_PORT?.trim() || "22";
  const user = process.env.LIVE_SFTP_USER?.trim() || null;
  const base = (process.env.LIVE_SFTP_BASE_DIR?.trim() || "/inbox").replace(/\/+$/, "");
  return host && user && process.env.LIVE_INBOX_DIR ? { host, port, user, base } : null;
}

/** «تصوير لايف» card on the album page (docs/ops/live-upload.md). */
export function LiveCard({ album }: { album: LiveAlbum }) {
  const env = sftpEnv();
  const qrUrl = liveQrUrl(siteUrl(), album.slug);
  const svg = qrSvg(qrUrl);
  return (
    <Card
      title="تصوير لايف"
      actions={album.live_mode ? <Badge tone="success">مباشر الآن</Badge> : <Badge>متوقف</Badge>}
    >
      <div className="space-y-4" data-testid="album-live">
        <p className="m-0 text-[15px] text-adm-muted">
          الكاميرا ترسل كل صورة فور التقاطها إلى الألبوم. أثناء البث المباشر تظهر الصور للضيوف مباشرة، الأحدث أولاً، وصفحة الألبوم تتحدّث وحدها.
        </p>
        {!album.is_published ? <Notice>الألبوم غير منشور بعد: انشره حتى يرى الضيوف الصور عند مسح الرمز.</Notice> : null}
        {album.locked ? null : (
          <ActionForm
            action={setLiveMode}
            submitLabel={album.live_mode ? "إيقاف التصوير اللايف" : "بدء التصوير اللايف"}
            kind={album.live_mode ? "ghost" : "primary"}
            testId="album-live-toggle"
          >
            <input type="hidden" name="id" value={album.id} />
            <input type="hidden" name="on" value={album.live_mode ? "0" : "1"} />
          </ActionForm>
        )}
        {album.live_mode ? <LiveCounter albumId={album.id} /> : null}

        {album.live_token ? (
          env ? (
            <div>
              <h3 className="mb-2 text-base font-semibold">إعداد الكاميرا (SFTP)</h3>
              <DL
                items={[
                  ["الخادم", <span key="h" dir="ltr">{env.host}</span>],
                  ["المنفذ", <span key="p" dir="ltr">{env.port}</span>],
                  ["اسم المستخدم", <span key="u" dir="ltr">{env.user}</span>],
                  ["كلمة المرور", "من المسؤول التقني (لا تُعرض هنا)"],
                  ["مجلد الألبوم", <code key="f" dir="ltr" className="break-all">{`${env.base}/${album.live_folder ?? album.live_token}`}</code>],
                  ...(album.live_folder ? ([["المجلد الطويل (يعمل أيضاً)", <code key="t" dir="ltr" className="break-all">{`${env.base}/${album.live_token}`}</code>]] as [string, ReactNode][]) : []),
                ]}
              />
              <p className="mt-2 text-[13px] text-adm-muted">المجلد خاص بهذا الألبوم وحده. الخطوات على الكاميرا في دليل التصوير اللايف. كل صورة تصل من الكاميرا يُضاف عليها شعار الاستوديو في الزاوية العلوية اليمنى.</p>
              {album.locked ? null : (
                <ActionForm action={setLiveFolder} submitLabel="حفظ اسم المجلد" kind="secondary" testId="album-live-folder">
                  <input type="hidden" name="id" value={album.id} />
                  <Field label="اسم قصير لمجلد الكاميرا (اختياري)" hint="أحرف إنجليزية صغيرة وأرقام و - فقط، مثل wedding. اتركه فارغاً لاستعمال المجلد الطويل.">
                    <input name="folder" defaultValue={album.live_folder ?? ""} dir="ltr" maxLength={31} autoComplete="off" spellCheck={false} pattern="[a-zA-Z0-9][a-zA-Z0-9\-]{1,30}" className={inputCls} />
                  </Field>
                </ActionForm>
              )}
            </div>
          ) : (
            <Notice>خادم استقبال الصور غير مُعدّ بعد على السيرفر (المسؤول التقني: docs/ops/live-upload.md).</Notice>
          )
        ) : null}

        <div>
          <h3 className="mb-2 text-base font-semibold">رمز QR للضيوف</h3>
          <div className="flex flex-wrap items-start gap-4">
            {/* Server-generated SVG of a fixed public URL: no user content inside. */}
            <div
              className="w-40 shrink-0 rounded-sm bg-white p-1 [&>svg]:h-auto [&>svg]:w-full"
              role="img"
              aria-label={`رمز QR لصفحة الألبوم: ${qrUrl}`}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="space-y-2">
              <p className="m-0 text-[13px] text-adm-muted break-all" dir="ltr">{qrUrl}</p>
              <QrActions svg={svg} fileName={`qr-${album.slug}.svg`} />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
