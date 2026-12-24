"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { AuditLogTable } from "@/components/settings/AuditLogTable";
import { ClipboardList } from "lucide-react";

export default function ActivityLogPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="Activity Log"
        description="Comprehensive read-only chronological record of important actions performed in the software — students, fees, payments, expenses, customizations, and backups."
        icon={<ClipboardList size={24} color="#fff" />}
        accentColor="#0284C7"
        accentBg="#F0F9FF"
        tag="History"
        adminOnly={true}
      >
        <AuditLogTable />
      </SettingsPageShell>
    </AppShell>
  );
}

