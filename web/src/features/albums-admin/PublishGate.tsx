"use client";

import { useEffect, useState } from "react";
import { UPLOAD_BUSY_EVENT, type UploadBusyDetail } from "./upload-busy";

/**
 * «نشر الألبوم» is available only with at least one ready photo and while nothing is uploading (design handoff), with
 * a sentence saying why when it is not. The server rules on publishing stay as they are; this only guides the admin.
 */
export function PublishGate({ albumId, readyCount, children }: { albumId: string; readyCount: number; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<UploadBusyDetail>).detail;
      if (d?.albumId === albumId) setBusy(d.busy);
    };
    window.addEventListener(UPLOAD_BUSY_EVENT, on);
    return () => window.removeEventListener(UPLOAD_BUSY_EVENT, on);
  }, [albumId]);
  const why = busy ? "النشر يتاح بعد اكتمال الرفع. الصور غير الجاهزة لا تظهر في الموقع." : readyCount === 0 ? "أضف صورة واحدة على الأقل لتتمكن من النشر." : "";
  return (
    <div className="flex flex-col items-end gap-1">
      <fieldset disabled={!!why} aria-describedby={why ? `${albumId}-pub-why` : undefined} className="contents">
        {children}
      </fieldset>
      {why ? (
        <span id={`${albumId}-pub-why`} className="max-w-[280px] text-[13px] text-adm-muted" data-testid="album-publish-why">
          {why}
        </span>
      ) : null}
    </div>
  );
}
