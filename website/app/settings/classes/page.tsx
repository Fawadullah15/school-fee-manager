"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { ClassesSectionsManager } from "@/components/settings/ClassesSectionsManager";
import { Layers } from "lucide-react";

export default function ClassesSettingsPage() {
  return (
    <AppShell>
      <SettingsPageShell
        title="Classes & Sections Structure"
        description="Define and organize your school's grades, levels (e.g. Nursery, Grade 8, O-Levels) and custom sections (e.g. Jasmine, Rose, Section-A). Students and fee templates link directly to these configured classes."
        icon={<Layers size={24} color="#fff" />}
        accentColor="#4F46E5"
        accentBg="#EEF2FF"
        tag="Academics"
      >
        <ClassesSectionsManager />
      </SettingsPageShell>
    </AppShell>
  );
}
