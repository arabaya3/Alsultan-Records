/**
 * A checkbox drawn as a switch, for forms that are saved with their own button (`name` is submitted as "on" when
 * checked, like a plain checkbox). Native input underneath: keyboard (Space) and screen readers work as usual.
 */
export function SwitchField({
  name,
  defaultChecked,
  label,
  onText = "ظاهر",
  offText = "مخفي",
  testId,
}: {
  name: string;
  defaultChecked?: boolean;
  label: string;
  onText?: string;
  offText?: string;
  testId?: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
      <span className="font-medium">{label}</span>
      <span className="relative inline-flex items-center gap-2">
        {/* Transparent over the whole switch: clicks, Space and assistive tech reach the real checkbox. */}
        <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" data-testid={testId} />
        <span className="hidden text-adm-ink peer-checked:inline">{onText}</span>
        <span className="text-adm-muted peer-checked:hidden">{offText}</span>
        <span
          aria-hidden="true"
          className="relative inline-flex h-[26px] w-[46px] items-center rounded-full bg-[#c9c2b4] transition-colors duration-150 peer-checked:bg-adm-gold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-adm-gold [&>span]:start-[23px] peer-checked:[&>span]:start-[3px]"
        >
          <span className="absolute top-[3px] size-5 rounded-full bg-white transition-[inset-inline-start] duration-150" />
        </span>
      </span>
    </label>
  );
}
