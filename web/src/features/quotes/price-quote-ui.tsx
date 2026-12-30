import { Field, inputCls } from "@/features/admin/ui";

/** Required «السعر» (agreed booking/event price, shekels). Saved as a draft price quote; validated again on the server. */
export function PriceField() {
  return (
    <Field label="السعر (شيكل)" hint="سعر المناسبة/الحجز المتفق عليه. يُحفظ كعرض سعر (مسودة) يمكنك إرساله للعميل.">
      <input
        name="price"
        required
        inputMode="decimal"
        dir="ltr"
        maxLength={16}
        pattern="[0-9٠-٩,٬.٫ ]+"
        placeholder="مثال: 1500"
        className={inputCls}
        data-testid="price-input"
      />
    </Field>
  );
}
