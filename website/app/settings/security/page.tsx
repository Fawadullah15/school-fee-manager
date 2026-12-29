"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { SecuritySettingsForm } from "@/components/settings/SecuritySettingsForm";
import { TotpCard } from "@/components/settings/TotpCard";
import { Lock } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function SecuritySettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Security & Session")}
        description={tl("Configure session inactivity auto-logout timers, failed PIN attempt lockout thresholds, and account security policies to protect school financial data.")}
        icon={<Lock size={24} color="#fff" />}
        accentColor="#DC2626"
        accentBg="#FEF2F2"
        tag={tl("Security")}
        adminOnly={true}
      >

        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          <SecuritySettingsForm />
          <TotpCard />
        </div>
      </SettingsPageShell>
    </AppShell>
  );
}
