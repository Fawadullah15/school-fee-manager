"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { FeeConfigurationManager } from "@/components/settings/FeeConfigurationManager";
import { Layers } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function FeeConfigurationSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Fee Structure & Configuration")}
        description={tl("Establish standardized tuition heads, class-wise fee schedules, and individual student scholarship concessions. These structures determine automatic monthly voucher calculations.")}
        icon={<Layers size={24} color="#fff" />}
        accentColor="#0284C7"
        accentBg="#F0F9FF"
        tag={tl("Financial Setup")}
      >
        <FeeConfigurationManager />
      </SettingsPageShell>
    </AppShell>
  );
}
