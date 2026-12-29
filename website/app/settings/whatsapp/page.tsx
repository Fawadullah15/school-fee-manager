"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { WhatsAppSettingsForm } from "@/components/settings/WhatsAppSettingsForm";
import { MessageSquare } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function WhatsAppSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("WhatsApp Configuration")}
        description={tl("Configure school WhatsApp contact details, default fee reminder message templates, and automatic placeholder tokens for parent communication.")}
        icon={<MessageSquare size={24} color="#fff" />}
        accentColor="#059669"
        accentBg="#ECFDF5"
        tag={tl("Communication")}
      >
        <WhatsAppSettingsForm />
      </SettingsPageShell>
    </AppShell>
  );
}
