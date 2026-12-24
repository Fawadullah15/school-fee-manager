"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { StaffManagementTable } from "@/components/settings/StaffManagementTable";
import { ShieldCheck } from "lucide-react";

export default function StaffUsersPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="Staff Accounts & Users"
        description="Create and manage staff login accounts. Assign Administrator, Cashier, or Viewer roles. Reset PINs and deactivate accounts when staff members leave."
        icon={<ShieldCheck size={24} color="#fff" />}
        accentColor="#7C3AED"
        accentBg="#F5F3FF"
        tag="Access Control"
        adminOnly={true}
      >

        <StaffManagementTable />
      </SettingsPageShell>
    </AppShell>
  );
}
