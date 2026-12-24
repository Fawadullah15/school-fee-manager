"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { FactoryResetCard } from "@/components/settings/FactoryResetCard";
import { AlertTriangle } from "lucide-react";

export default function DangerZoneSettingsPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="Danger Zone & Factory Reset"
        description="High-risk administrative operations. Perform a complete system factory reset to wipe student rosters, fee vouchers, and payment records to return to a fresh installation state."
        icon={<AlertTriangle size={24} color="#fff" />}
        accentColor="#DC2626"
        accentBg="#FEF2F2"
        tag="Destructive"
        adminOnly={true}
      >

        <FactoryResetCard />
      </SettingsPageShell>
    </AppShell>
  );
}
