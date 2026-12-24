"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { GSMSettingsForm } from "@/components/settings/GSMSettingsForm";
import { Radio } from "lucide-react";

export default function GSMSettingsPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="GSM / SMS Settings"
        description="Configure your physical GSM/LTE modem, serial COM port, baud rate, and check real-time hardware connectivity status."
        icon={<Radio size={24} color="#fff" />}
        accentColor="#0284C7"
        accentBg="#F0F9FF"
        tag="Hardware & SMS"
      >
        <GSMSettingsForm />
      </SettingsPageShell>
    </AppShell>
  );
}
