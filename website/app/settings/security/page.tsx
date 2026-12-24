"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { SecuritySettingsForm } from "@/components/settings/SecuritySettingsForm";
import { Lock } from "lucide-react";

export default function SecuritySettingsPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="Security & Session"
        description="Configure session inactivity auto-logout timers, failed PIN attempt lockout thresholds, and account security policies to protect school financial data."
        icon={<Lock size={24} color="#fff" />}
        accentColor="#DC2626"
        accentBg="#FEF2F2"
        tag="Security"
        adminOnly={true}
      >

        <SecuritySettingsForm />
      </SettingsPageShell>
    </AppShell>
  );
}
