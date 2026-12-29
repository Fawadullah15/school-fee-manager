"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { LicenseSettingsCard } from "@/components/settings/LicenseSettingsCard";
import { ShieldCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function LicenseSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Software License & Activation")}
        description={tl("View your offline software license status, cryptographic activation details, subscription term, or enter an activation key provided by your software administrator.")}
        icon={<ShieldCheck size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag={tl("Licensing")}
        adminOnly={true}
      >

        <LicenseSettingsCard />
      </SettingsPageShell>
    </AppShell>
  );
}



