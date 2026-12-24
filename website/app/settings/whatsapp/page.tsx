"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { WhatsAppSettingsForm } from "@/components/settings/WhatsAppSettingsForm";
import { MessageSquare } from "lucide-react";

export default function WhatsAppSettingsPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="WhatsApp Configuration"
        description="Configure school WhatsApp contact details, default fee reminder message templates, and automatic placeholder tokens for parent communication."
        icon={<MessageSquare size={24} color="#fff" />}
        accentColor="#059669"
        accentBg="#ECFDF5"
        tag="Communication"
      >
        <WhatsAppSettingsForm />
      </SettingsPageShell>
    </AppShell>
  );
}
