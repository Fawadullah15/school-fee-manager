"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { fetchReceiptQrObjectUrl, getWhatsAppReceiptUrl } from "@/lib/api";
import { MessageCircle } from "lucide-react";

/**
 * Receipt QR code (fetched as an authenticated blob, since an <img> cannot
 * send the auth header) plus a WhatsApp receipt share button.
 * Rendered outside the printable receipt area.
 */
export function ReceiptQrWhatsApp({ paymentId }: { paymentId: number }) {
  const { tl, tlf } = useLanguage();
  const { error: toastError } = useToast();
  const [qrUrl, setQrUrl] = useState<string>("");
  const [qrFailed, setQrFailed] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;
    setQrUrl("");
    setQrFailed(false);
    fetchReceiptQrObjectUrl(paymentId)
      .then((url) => {
        objectUrl = url;
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [paymentId]);

  const handleWhatsApp = async () => {
    setIsSending(true);
    try {
      const { url } = await getWhatsAppReceiptUrl(paymentId);
      if (!url) throw new Error("No WhatsApp link was returned for this receipt.");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      toastError(tl("WhatsApp Receipt Failed"), err?.message || tl("Could not prepare the WhatsApp receipt."));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="no-print"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "1.25rem",
        flexWrap: "wrap",
        padding: "1rem 1.25rem",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        backgroundColor: "var(--color-surface)",
      }}
    >
      {qrUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={qrUrl}
          alt={tl("QR code for this payment receipt")}
          width={112}
          height={112}
          loading="lazy"
          decoding="async"
          style={{ backgroundColor: "#FFFFFF", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" }}
        />
      ) : (
        <div
          aria-hidden="true"
          style={{
            width: 112,
            height: 112,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            fontSize: "0.75rem",
            color: "var(--color-text-secondary)",
            border: "1px dashed var(--color-border)",
            borderRadius: "var(--radius-sm)",
            padding: "0.5rem",
          }}
        >
          {qrFailed ? tl("QR unavailable") : tl("Loading QR…")}
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <div style={{ fontWeight: 700, fontSize: "0.9375rem" }}>{tl("Share this receipt")}</div>
        <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0, maxWidth: "380px" }}>{tl("Parents can scan the QR code to verify the receipt, or send it to them on WhatsApp.")}</p>
        <div>
          <Button
            variant="primary"
            size="md"
            icon={<MessageCircle size={16} />}
            onClick={handleWhatsApp}
            isLoading={isSending}
            aria-label={tl("Send receipt on WhatsApp")}
          >{tl("Send Receipt on WhatsApp")}</Button>
        </div>
      </div>
    </div>
  );
}
