"use client";

import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  getSchoolProfile,
  updateSchoolProfile,
  uploadSchoolLogo,
  removeSchoolLogo,
} from "@/lib/api";
import { SchoolProfile } from "@/types/auth";
import { School, MapPin, Phone, Globe, Upload, Trash2, Save, Coins } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{
      background: "var(--color-card)",
      border: "1px solid var(--color-border)",
      borderRadius: "var(--radius-lg)",
      overflow: "hidden",
      boxShadow: "var(--shadow-sm)",
    }}>
      {/* Card Header */}
      <div style={{
        padding: "1.125rem 1.5rem",
        borderBottom: "1px solid var(--color-border)",
        background: "var(--color-surface)",
        display: "flex",
        alignItems: "center",
        gap: "0.75rem",
      }}>
        <div style={{
          width: "34px", height: "34px",
          borderRadius: "var(--radius-sm)",
          background: "var(--color-secondary)",
          color: "var(--color-primary)",
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}>
          {icon}
        </div>
        <div>
          <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text)", lineHeight: 1.2 }}>
            {title}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.125rem" }}>
            {description}
          </div>
        </div>
      </div>
      {/* Card Body */}
      <div style={{ padding: "1.5rem" }}>
        {children}
      </div>
    </div>
  );
}

export function SchoolProfileForm() {
  const { tl } = useLanguage();
  const { success, warning, error, info } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [profile, setProfile] = useState<SchoolProfile>({
    school_name: "",
    short_name: "",
    address: "",
    phone: "",
    email: "",
    website: "",
    principal_name: "",
    currency: "PKR",
    country: "Pakistan",
    timezone: "Asia/Karachi",
    receipt_header: "Official Fee Receipt",
    receipt_footer: "Thank you. Please retain this receipt for official records.",
    logo_data: null,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { loadProfile(); }, []);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const data = await getSchoolProfile();
      setProfile(data);
    } catch (err: any) {
      error(tl("Profile Load Error"), err.message || tl("Failed to load school profile."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await updateSchoolProfile(profile);
      setProfile(updated);
      success(tl("Profile Saved"), tl("School profile updated successfully."));
    } catch (err: any) {
      error(tl("Save Failed"), err.message || tl("Failed to update school profile."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(file.type)) {
      error(tl("Invalid Format"), tl("Please upload a PNG, JPG, or WebP image."));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      error(tl("File Too Large"), tl("Image exceeds 2MB limit."));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const updated = await uploadSchoolLogo(reader.result as string);
        setProfile(updated);
        success(tl("Logo Uploaded"), tl("Official logo uploaded successfully."));
      } catch (err: any) {
        error(tl("Upload Failed"), err.message || tl("Failed to upload logo."));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = async () => {
    try {
      const updated = await removeSchoolLogo();
      setProfile(updated);
      info(tl("Logo Removed"), tl("Official logo removed."));
    } catch (err: any) {
      error(tl("Removal Failed"), err.message || tl("Failed to remove logo."));
    }
  };

  if (isLoading) {
    return (
      <div style={{
        padding: "3rem", textAlign: "center",
        color: "var(--color-text-secondary)", fontSize: "0.875rem",
      }}>
        {tl("Loading school profile…")} </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* 1. Branding & Logo */}
      <SectionCard
        icon={<School size={18} />}
        title={tl("Official School Branding & Logo")}
        description={tl("Displayed on fee vouchers, thermal receipts, and financial reports")}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", paddingBottom: "1.25rem", marginBottom: "1.25rem", borderBottom: "1px solid var(--color-border)" }}>
          {/* Logo Preview */}
          <div style={{
            width: "88px", height: "88px",
            borderRadius: "var(--radius-md)",
            border: "2px dashed var(--color-border)",
            background: "var(--color-surface)",
            display: "flex", alignItems: "center", justifyContent: "center",
            overflow: "hidden", flexShrink: 0,
          }}>
            {profile.logo_data ? (
              <img src={profile.logo_data} alt={tl("School Logo")} loading="lazy" decoding="async" width={96} height={96} style={{ width: "100%", height: "100%", objectFit: "contain", padding: "6px" }} />
            ) : (
              <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", textAlign: "center", padding: "0.5rem" }}>{tl("No Logo")}</span>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <input type="file" ref={fileInputRef} onChange={handleLogoUpload} accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} />
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <Button type="button" variant="outline" size="sm" icon={<Upload size={13} />} onClick={() => fileInputRef.current?.click()}>
                {profile.logo_data ? tl("Replace Logo") : tl("Upload Logo")}
              </Button>
              {profile.logo_data && (
                <Button type="button" variant="outline" size="sm" icon={<Trash2 size={13} />} onClick={handleRemoveLogo}
                  style={{ color: "var(--color-error)", borderColor: "var(--color-error-border)" }}>
                  {tl("Remove")} </Button>
              )}
            </div>
            <p style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", margin: 0 }}>
              {tl("PNG, JPG, WebP · Max 2 MB")} </p>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <Input label={tl("Receipt Header Title")} value={profile.receipt_header}
            onChange={(e) => setProfile({ ...profile, receipt_header: e.target.value })}
            placeholder={tl("Official Fee Receipt")} />
          <Input label={tl("Receipt Footer Note")} value={profile.receipt_footer}
            onChange={(e) => setProfile({ ...profile, receipt_footer: e.target.value })}
            placeholder={tl("Thank you. Please retain this receipt.")} />
        </div>
      </SectionCard>

      {/* 2. Institutional Info */}
      <SectionCard
        icon={<MapPin size={18} />}
        title={tl("Institutional Information")}
        description={tl("Centralized contact and administrative details for official records")}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <Input label={tl("School Name")} value={profile.school_name}
            onChange={(e) => setProfile({ ...profile, school_name: e.target.value })} required />
          <Input label={tl("Short Name / Abbreviation")} value={profile.short_name}
            onChange={(e) => setProfile({ ...profile, short_name: e.target.value })}
            placeholder={tl("e.g. SGHS")} />
          <div style={{ gridColumn: "1 / -1" }}>
            <Input label={tl("Campus Address")} value={profile.address}
              onChange={(e) => setProfile({ ...profile, address: e.target.value })} required />
          </div>
          <Input label={tl("Contact Phone")} value={profile.phone}
            onChange={(e) => setProfile({ ...profile, phone: e.target.value })} required />
          <Input label={tl("Official Email")} type="email" value={profile.email}
            onChange={(e) => setProfile({ ...profile, email: e.target.value })} required />
          <Input label={tl("Website")} value={profile.website}
            onChange={(e) => setProfile({ ...profile, website: e.target.value })}
            placeholder={tl("www.school.edu.pk")} />
          <Input label={tl("Principal / Head Name")} value={profile.principal_name || ""}
            onChange={(e) => setProfile({ ...profile, principal_name: e.target.value })}
            placeholder={tl("e.g. Prof. Tariq Mahmood")} />
        </div>
      </SectionCard>

      {/* 3. Regional Settings */}
      <SectionCard
        icon={<Coins size={18} />}
        title={tl("Regional & Currency Configuration")}
        description={tl("Currency and formatting used across fee structures, vouchers, and ledger records")}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
          <Input label={tl("Currency Code")} value={profile.currency}
            onChange={(e) => setProfile({ ...profile, currency: e.target.value })} required />
          <Input label={tl("Country")} value={profile.country}
            onChange={(e) => setProfile({ ...profile, country: e.target.value })} required />
          <Input label={tl("Timezone")} value={profile.timezone}
            onChange={(e) => setProfile({ ...profile, timezone: e.target.value })} required />
        </div>
      </SectionCard>

      {/* Save Button */}
      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.25rem" }}>
        <Button type="submit" variant="primary" icon={<Save size={15} />} isLoading={isSaving}>
          {tl("Save School Profile")} </Button>
      </div>
    </form>
  );
}
