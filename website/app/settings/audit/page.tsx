"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { AuditLogTable } from "@/components/settings/AuditLogTable";
import { ClipboardList } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function ActivityLogPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Activity Log")}
        description={tl("Comprehensive read-only chronological record of important actions performed in the software — students, fees, payments, expenses, customizations, and backups.")}
        icon={<ClipboardList size={24} color="#fff" />}
        accentColor="#0284C7"
        accentBg="#F0F9FF"
        tag={tl("History")}
        adminOnly={true}
      >
        <AuditLogTable />
      </SettingsPageShell>
    </AppShell>
  );
}

