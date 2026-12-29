"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { StaffManagementTable } from "@/components/settings/StaffManagementTable";
import { ShieldCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function StaffUsersPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Staff Accounts & Users")}
        description={tl("Create and manage staff login accounts. Assign Administrator, Cashier, or Viewer roles. Reset PINs and deactivate accounts when staff members leave.")}
        icon={<ShieldCheck size={24} color="#fff" />}
        accentColor="#7C3AED"
        accentBg="#F5F3FF"
        tag={tl("Access Control")}
        adminOnly={true}
      >

        <StaffManagementTable />
      </SettingsPageShell>
    </AppShell>
  );
}
