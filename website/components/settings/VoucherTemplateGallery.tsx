"use client";

/**
 * Ready-made voucher/receipt template gallery.
 *
 * Shown at the top of Settings → Voucher & Receipt Customization.
 * Each card renders a live thumbnail of the preset with the school's
 * real profile (name/logo) and clearly-labelled demo student data via
 * the shared VoucherTileRenderer — the same renderer the Visual
 * Designer and fee voucher modal use. One click applies + saves the
 * preset to the school's active template; the full designer below
 * remains available for customization afterwards.
 */

import React, { useMemo, useState } from "react";
import { CheckCircle2, Eye, LayoutTemplate, Loader2, PencilRuler, Printer } from "lucide-react";
import {
  VOUCHER_PRESETS,
  VoucherPreset,
  PresetTemplateType,
  buildPresetElements,
  detectPresetState,
} from "@/lib/voucher-presets";
import {
  VoucherTileRenderer,
  DEFAULT_SAMPLE_STUDENT,
  DEFAULT_SAMPLE_PAYMENT_RECEIPT,
} from "@/components/settings/VoucherTileRenderer";
import { ensureProtectedQuantumAiFooter } from "@/lib/voucher-customization-context";
import { Modal } from "@/components/ui/Modal";
import { useLanguage } from "@/lib/i18n-context";
import { previewCustomVoucherPDF } from "@/lib/api";
import { printPDFDocument } from "@/lib/pdf-service";
import { useToast } from "@/components/ui/Toast";
import type { VoucherDesignElement, VoucherTemplate } from "@/types/voucher_template";
import type { SchoolProfile } from "@/types/auth";

export interface VoucherTemplateGalleryProps {
  template: VoucherTemplate | null;
  templateType: PresetTemplateType;
  profile: SchoolProfile | null;
  elements: VoucherDesignElement[];
  isSaving: boolean;
  isViewer: boolean;
  onApplyPreset: (preset: VoucherPreset) => Promise<boolean>;
  /** Test/harness override for the sample-print action. */
  onPrintSample?: () => Promise<void>;
}

const STR = {
  en: {
    title: "Ready-made templates",
    subtitle:
      "Pick a professional design in one click. It saves instantly for single and bulk vouchers — then customize anything below.",
    demoNote: "Preview uses demo student data with your school name and logo.",
    apply: "Use this template",
    applying: "Applying…",
    active: "Active",
    customized: "Customized",
    preview: "Preview",
    printSample: "Print sample PDF",
    printing: "Preparing PDF…",
    close: "Close",
    useAndClose: "Use this template",
    viewerNote: "Viewers can preview templates but cannot apply them.",
    confirmReplace:
      "Replace your current design with this template? Your saved design will be overwritten (you can customize again afterwards).",
  },
  ur: {
    title: "تیار شدہ ٹیمپلیٹس",
    subtitle:
      "ایک کلک میں پیشہ ورانہ ڈیزائن منتخب کریں۔ یہ فوراً محفوظ ہو جاتا ہے اور واحد و بلک واؤچرز پر لاگو ہوتا ہے — بعد میں نیچے مکمل تخصیص ممکن ہے۔",
    demoNote: "پیش نظارہ میں آپ کے اسکول کے نام و لوگو کے ساتھ ڈیمو طالب علم کا ڈیٹا ہے۔",
    apply: "یہ ٹیمپلیٹ استعمال کریں",
    applying: "لاگو ہو رہا ہے…",
    active: "فعال",
    customized: "تبدیل شدہ",
    preview: "پیش نظارہ",
    printSample: "نمونہ PDF پرنٹ کریں",
    printing: "PDF تیار ہو رہی ہے…",
    close: "بند کریں",
    useAndClose: "یہ ٹیمپلیٹ استعمال کریں",
    viewerNote: "ناظرین ٹیمپلیٹس دیکھ سکتے ہیں مگر لاگو نہیں کر سکتے۔",
    confirmReplace:
      "موجودہ ڈیزائن اس ٹیمپلیٹ سے بدل دیں؟ محفوظ شدہ ڈیزائن ختم ہو جائے گا (بعد میں دوبارہ تخصیص ممکن ہے)۔",
  },
} as const;

function PresetThumbnail({
  preset,
  templateType,
  profile,
  maxWidthPx,
  maxHeightPx,
}: {
  preset: VoucherPreset;
  templateType: PresetTemplateType;
  profile: SchoolProfile | null;
  maxWidthPx: number;
  maxHeightPx: number;
}) {
  const elements = useMemo(
    () =>
      ensureProtectedQuantumAiFooter(
        buildPresetElements(preset, templateType),
        preset.layout.voucher_width_mm,
        preset.layout.voucher_height_mm
      ),
    [preset, templateType]
  );
  const pxPerMm = Math.min(
    maxWidthPx / preset.layout.voucher_width_mm,
    maxHeightPx / preset.layout.voucher_height_mm
  );
  const sample =
    templateType === "PAYMENT_RECEIPT" ? DEFAULT_SAMPLE_PAYMENT_RECEIPT : DEFAULT_SAMPLE_STUDENT;
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        height: `${maxHeightPx}px`,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      <VoucherTileRenderer
        elements={elements}
        voucherWidthMm={preset.layout.voucher_width_mm}
        voucherHeightMm={preset.layout.voucher_height_mm}
        pxPerMm={pxPerMm}
        profile={profile}
        studentData={sample}
      />
    </div>
  );
}

export function VoucherTemplateGallery({
  template,
  templateType,
  profile,
  elements,
  isSaving,
  isViewer,
  onApplyPreset,
  onPrintSample,
}: VoucherTemplateGalleryProps) {
  const { language , tl} = useLanguage();
  const { success, error: toastError } = useToast();
  const s = STR[language];
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [previewPreset, setPreviewPreset] = useState<VoucherPreset | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  const state = useMemo(
    () => detectPresetState(template, elements),
    [template, elements]
  );

  const handleApply = async (preset: VoucherPreset) => {
    if (isViewer || applyingId) return;
    const isCurrent = state.preset?.id === preset.id && state.isPristine;
    if (isCurrent) return;
    // Replacing a hand-customized design deserves one explicit confirm;
    // switching between pristine presets stays one-click.
    const hasCustomDesign = !state.preset || !state.isPristine;
    if (hasCustomDesign && elements.length > 0 && !window.confirm(s.confirmReplace)) {
      return;
    }
    setApplyingId(preset.id);
    try {
      const ok = await onApplyPreset(preset);
      if (ok) setPreviewPreset(null);
    } finally {
      setApplyingId(null);
    }
  };

  const handlePrintSample = async () => {
    if (isPrinting) return;
    setIsPrinting(true);
    try {
      if (onPrintSample) {
        await onPrintSample();
      } else {
        const res = await previewCustomVoucherPDF({
          template_id: template?.id ?? null,
          is_sample_preview: true,
        });
        if (!res?.file_id) throw new Error("PDF was not generated.");
        await printPDFDocument(res.file_id);
        success(tl("Sample PDF ready"), tl("Opened the print dialog for a sample voucher."));
      }
    } catch (err: any) {
      toastError(tl("Print Failed"), err?.message || "Could not generate the sample PDF.");
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <section
      aria-label={s.title}
      style={{
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)",
        padding: "1.25rem",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ minWidth: 0, flex: "1 1 320px" }}>
          <h2
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "1.0625rem",
              margin: 0,
            }}
          >
            <LayoutTemplate size={20} aria-hidden="true" />
            {s.title}
          </h2>
          <p style={{ margin: "0.375rem 0 0", fontSize: "0.875rem", lineHeight: 1.55 }}>
            {tl(String(s.subtitle ?? ""))}
          </p>
          <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
            {isViewer ? s.viewerNote : s.demoNote}
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrintSample}
          disabled={isPrinting || !template}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            minHeight: "44px",
            padding: "0.625rem 1rem",
            borderRadius: "var(--radius-full)",
            border: "1px solid var(--color-border)",
            backgroundColor: "#FFFFFF",
            color: "var(--color-text)",
            fontWeight: 600,
            fontSize: "0.875rem",
            cursor: isPrinting ? "wait" : "pointer",
          }}
        >
          {isPrinting ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}
          {isPrinting ? s.printing : s.printSample}
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))",
          gap: "1rem",
        }}
      >
        {VOUCHER_PRESETS.map((preset) => {
          const isActivePreset = state.preset?.id === preset.id;
          const isPristineActive = isActivePreset && state.isPristine;
          const isApplying = applyingId === preset.id;
          return (
            <article
              key={preset.id}
              data-preset-id={preset.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.625rem",
                padding: "0.875rem",
                borderRadius: "var(--radius-md)",
                border: isPristineActive
                  ? "2px solid var(--color-primary)"
                  : "1px solid var(--color-border)",
                backgroundColor: "#FFFFFF",
                boxSizing: "border-box",
                minWidth: 0,
              }}
            >
              <div
                style={{
                  backgroundColor: "var(--color-surface-soft)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.625rem 0.375rem",
                }}
              >
                <PresetThumbnail
                  preset={preset}
                  templateType={templateType}
                  profile={profile}
                  maxWidthPx={240}
                  maxHeightPx={228}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: "0.9375rem" }}>{preset.name[language]}</h3>
                {isPristineActive && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                      fontSize: "0.6875rem",
                      fontWeight: 700,
                      padding: "0.1875rem 0.5rem",
                      borderRadius: "var(--radius-full)",
                      backgroundColor: "var(--color-primary)",
                      color: "#FFFFFF",
                    }}
                  >
                    <CheckCircle2 size={12} /> {s.active}
                  </span>
                )}
                {isActivePreset && !state.isPristine && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                      fontSize: "0.6875rem",
                      fontWeight: 700,
                      padding: "0.1875rem 0.5rem",
                      borderRadius: "var(--radius-full)",
                      backgroundColor: "#FEF3C7",
                      color: "#92400E",
                    }}
                  >
                    <PencilRuler size={12} /> {s.customized}
                  </span>
                )}
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {preset.printHint[language]}
                </span>
              </div>

              <p
                style={{
                  margin: 0,
                  fontSize: "0.8125rem",
                  lineHeight: 1.5,
                  color: "var(--color-text-secondary)",
                  flex: 1,
                }}
              >
                {preset.description[language]}
              </p>

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => handleApply(preset)}
                  disabled={isViewer || isPristineActive || isSaving || applyingId !== null}
                  aria-pressed={isPristineActive}
                  style={{
                    flex: "1 1 140px",
                    minHeight: "48px",
                    padding: "0.625rem 0.875rem",
                    borderRadius: "var(--radius-full)",
                    border: "none",
                    backgroundColor: isPristineActive ? "#E5E7EB" : "var(--color-primary)",
                    color: isPristineActive ? "var(--color-text-secondary)" : "#FFFFFF",
                    fontWeight: 700,
                    fontSize: "0.875rem",
                    cursor: isViewer || isPristineActive ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.375rem",
                  }}
                >
                  {isApplying && <Loader2 size={16} className="animate-spin" />}
                  {isPristineActive ? s.active : isApplying ? s.applying : s.apply}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPreset(preset)}
                  aria-label={`${s.preview}: ${preset.name[language]}`}
                  style={{
                    minHeight: "48px",
                    minWidth: "48px",
                    padding: "0.625rem 0.875rem",
                    borderRadius: "var(--radius-full)",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "#FFFFFF",
                    color: "var(--color-text)",
                    fontWeight: 600,
                    fontSize: "0.875rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.375rem",
                  }}
                >
                  <Eye size={16} /> {s.preview}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <Modal
        isOpen={previewPreset !== null}
        onClose={() => setPreviewPreset(null)}
        title={previewPreset ? previewPreset.name[language] : ""}
        maxWidth="640px"
        footer={
          previewPreset ? (
            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setPreviewPreset(null)}
                style={{
                  minHeight: "48px",
                  padding: "0.625rem 1.125rem",
                  borderRadius: "var(--radius-full)",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "#FFFFFF",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {s.close}
              </button>
              <button
                type="button"
                onClick={() => handleApply(previewPreset)}
                disabled={isViewer || applyingId !== null}
                style={{
                  minHeight: "48px",
                  padding: "0.625rem 1.125rem",
                  borderRadius: "var(--radius-full)",
                  border: "none",
                  backgroundColor: "var(--color-primary)",
                  color: "#FFFFFF",
                  fontWeight: 700,
                  cursor: isViewer ? "not-allowed" : "pointer",
                }}
              >
                {applyingId === previewPreset.id ? s.applying : s.useAndClose}
              </button>
            </div>
          ) : undefined
        }
      >
        {previewPreset && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>
              {previewPreset.description[language]} · {previewPreset.printHint[language]}
            </p>
            <div
              style={{
                backgroundColor: "var(--color-surface-soft)",
                borderRadius: "var(--radius-sm)",
                padding: "1rem 0.5rem",
                overflowX: "auto",
              }}
            >
              <PresetThumbnail
                preset={previewPreset}
                templateType={templateType}
                profile={profile}
                maxWidthPx={540}
                maxHeightPx={560}
              />
            </div>
            <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
              {s.demoNote}
            </p>
          </div>
        )}
      </Modal>
    </section>
  );
}
