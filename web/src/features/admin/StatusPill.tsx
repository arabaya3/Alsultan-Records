import type { ReactNode } from "react";
import type { Tone } from "./ui";

/** Status as a soft pill with a dot («● منشور»), as in the designs. */
export function StatusPill({ label, tone = "neutral", icon }: { label: string; tone?: Tone; icon?: ReactNode }) {
  const cls =
    tone === "success"
      ? "bg-adm-pub-bg text-adm-pub"
      : tone === "gold"
        ? "bg-adm-draft-bg text-adm-draft"
        : tone === "danger"
          ? "bg-adm-danger-bg text-adm-danger-text"
          : "bg-adm-hidden-bg text-adm-hidden";
  return (
    <span className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] ${cls}`}>
      {icon ?? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {label}
    </span>
  );
}
