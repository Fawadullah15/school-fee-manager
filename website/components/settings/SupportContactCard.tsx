"use client";
/** School support contact card: configured values with real links,
 * or an honest "not set yet" empty state. Never placeholder data. */
import React, { useEffect, useState } from "react";
import { LifeBuoy, Mail, MessageCircle, Phone } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useLanguage } from "@/lib/i18n-context";
import {
  SupportContact, cachedSupportContact, hasSupportContact, loadSupportContact,
} from "@/lib/support-contact";

export function SupportContactCard() {
  const { t , tl, tlf } = useLanguage();
  const [contact, setContact] = useState<SupportContact | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setContact(cachedSupportContact());
    loadSupportContact()
      .then(setContact)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const row = (icon: React.ReactNode, label: string, value: string, href: string) => (
    <a href={href} style={{
      display: "flex", alignItems: "center", gap: "0.75rem", minHeight: 48,
      padding: "0.5rem 0.75rem", borderRadius: "var(--radius-md)",
      background: "var(--color-surface-soft)", color: "var(--color-text)",
      textDecoration: "none", fontWeight: 600, overflowWrap: "anywhere",
    }}>
      <span className="icon-badge icon-badge--green" aria-hidden="true">{icon}</span>
      <span>{tl(String(label ?? ""))}: {value}</span>
    </a>
  );

  return (
    <Card>
      <CardHeader title={t("supportContact")} />
      <CardBody>
        {loading && !hasSupportContact(contact) ? (
          <p role="status">{t("loading")}</p>
        ) : hasSupportContact(contact) ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            {contact?.phone && row(<Phone size={18} />, tl("Phone"), contact.phone,
              `tel:${contact.phone.replace(/[^+\d]/g, "")}`)}
            {contact?.whatsapp && row(<MessageCircle size={18} />, tl("WhatsApp"), contact.whatsapp,
              `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`)}
            {contact?.email && row(<Mail size={18} />, tl("Email"), contact.email,
              `mailto:${contact.email}`)}
          </div>
        ) : (
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
            <span className="icon-badge icon-badge--amber" aria-hidden="true">
              <LifeBuoy size={19} />
            </span>
            <p style={{ margin: 0 }}>{t("supportNotSet")}</p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
