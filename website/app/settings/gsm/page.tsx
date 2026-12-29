"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { GSMSettingsForm } from "@/components/settings/GSMSettingsForm";
import { Radio } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function GSMSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("GSM / SMS Settings")}
        description={tl("Configure your physical GSM/LTE modem, serial COM port, baud rate, and check real-time hardware connectivity status.")}
        icon={<Radio size={24} color="#fff" />}
        accentColor="#0284C7"
        accentBg="#F0F9FF"
        tag={tl("Hardware & SMS")}
      >
        <GSMSettingsForm />
      </SettingsPageShell>
    </AppShell>
  );
}
