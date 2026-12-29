"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { FactoryResetCard } from "@/components/settings/FactoryResetCard";
import { AlertTriangle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function DangerZoneSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Danger Zone & Factory Reset")}
        description={tl("High-risk administrative operations. Perform a complete system factory reset to wipe student rosters, fee vouchers, and payment records to return to a fresh installation state.")}
        icon={<AlertTriangle size={24} color="#fff" />}
        accentColor="#DC2626"
        accentBg="#FEF2F2"
        tag={tl("Destructive")}
        adminOnly={true}
      >

        <FactoryResetCard />
      </SettingsPageShell>
    </AppShell>
  );
}
