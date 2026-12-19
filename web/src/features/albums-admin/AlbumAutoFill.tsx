"use client";

import { useEffect, useRef } from "react";
import { guessCategory, sourceLabelFor } from "./autofill";

/**
 * NEW album form only (owner, 2026-12-19): fills «التصنيف» from the title and «اسم المصدر» from the source link
 * (the studio name when there is none), like AutoSlug fills the slug. A field the admin changes by hand is left alone
 * from then on. Renders nothing; it only listens to the fields of its form.
 */
export function AlbumAutoFill({ categories }: { categories: { id: string; title: string }[] }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const field = (name: string) => form.elements.namedItem(name);
    const title = field("title");
    const category = field("category_id");
    const url = field("source_url");
    const label = field("source_label");
    if (!(title instanceof HTMLInputElement) || !(category instanceof HTMLSelectElement)) return;
    if (!(url instanceof HTMLInputElement) || !(label instanceof HTMLInputElement)) return;

    let catTouched = false;
    let labelTouched = false;
    const fillCategory = () => {
      if (!catTouched) category.value = guessCategory(title.value, categories);
    };
    const fillLabel = () => {
      if (!labelTouched) label.value = sourceLabelFor(url.value);
    };
    const touchCat = () => (catTouched = true);
    const touchLabel = () => (labelTouched = true);
    const reset = () => {
      catTouched = false;
      labelTouched = false;
      // after the browser's own reset of the fields
      setTimeout(() => {
        fillCategory();
        fillLabel();
      });
    };

    if (!label.value) fillLabel();
    title.addEventListener("input", fillCategory);
    url.addEventListener("input", fillLabel);
    category.addEventListener("change", touchCat);
    label.addEventListener("input", touchLabel);
    form.addEventListener("reset", reset);
    return () => {
      title.removeEventListener("input", fillCategory);
      url.removeEventListener("input", fillLabel);
      category.removeEventListener("change", touchCat);
      label.removeEventListener("input", touchLabel);
      form.removeEventListener("reset", reset);
    };
  }, [categories]);

  return <span ref={ref} hidden />;
}
