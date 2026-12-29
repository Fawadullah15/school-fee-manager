"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { SchoolProfileForm } from "@/components/settings/SchoolProfileForm";
import { School } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function SchoolProfilePage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("School Profile & Branding")}
        description={tl("Configure your institutional name, campus address, official logo, receipt header text, and regional settings. These details appear on all printed fee vouchers and financial reports.")}
        icon={<School size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag={tl("Profile")}
      >
        <SchoolProfileForm />
      </SettingsPageShell>
    </AppShell>
  );
}
