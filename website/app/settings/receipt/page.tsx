"use client";

import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader, CardBody, CardFooter } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { getReceiptSettings, updateReceiptSettings, getSchoolProfile, updateSchoolProfile, uploadSchoolLogo, removeSchoolLogo } from "@/lib/api";
import { ReceiptSettings, ReceiptSettingsUpdate } from "@/types/payment";
import {
  FileText,
  Building,
  Upload,
  Trash2,
  Save,
  GraduationCap,
  Sparkles,
  Smartphone,
} from "lucide-react";

export default function ReceiptSettingsPage() {
  const [settings, setSettings] = useState<ReceiptSettings>({
    school_name: "The City Grammar School",
    school_address: "Civil Lines, Near Cantt Road, Lahore",
    school_phone: "+92 42 35789123 / 0300-1234567",
    school_email: "accounts@citygrammar.edu.pk",
    school_website: "www.citygrammar.edu.pk",
    logo_data_url: null,
    receipt_footer: "Thank you for your timely payment. Please retain this receipt for your records.",
    thermal_width: "80mm",
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const { success, error: toastError } = useToast();

  useEffect(() => {
    Promise.allSettled([getReceiptSettings(), getSchoolProfile()])
      .then(([receipt, profile]) => {
        const data = receipt.status === "fulfilled" ? receipt.value : null;
        const prof = profile.status === "fulfilled" ? profile.value : null;
        if (data) {
          setSettings({
            ...data,
            // One logo everywhere: fall back to the school-profile logo
            // (sidebar) so both stores always show the same image.
            logo_data_url: data.logo_data_url || prof?.logo_data || null,
            school_name: data.school_name && data.school_name !== "School Name"
              ? data.school_name : (prof?.school_name || data.school_name),
          });
        }
      })
      .catch((err) => {
        console.error("Failed to load receipt settings:", err);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      setLogoError("Logo file size must be less than 2MB.");
      return;
    }

    // Validate type
    if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type)) {
      setLogoError("Please upload a valid image file (PNG, JPG, SVG, WebP).");
      return;
    }

    setLogoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setSettings((prev) => ({
        ...prev,
        logo_data_url: reader.result as string,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setSettings((prev) => ({
      ...prev,
      logo_data_url: null,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const updated = await updateReceiptSettings(settings);
      // Keep the school profile (sidebar, reports, vouchers) in sync so
      // the name and logo saved here appear everywhere immediately.
      try {
        await updateSchoolProfile({
          school_name: settings.school_name,
          address: settings.school_address,
          phone: settings.school_phone,
          email: settings.school_email || "",
          website: settings.school_website || "",
          receipt_footer: settings.receipt_footer,
        } as any);
        if (settings.logo_data_url) await uploadSchoolLogo(settings.logo_data_url);
        else await removeSchoolLogo();
      } catch (syncErr) {
        console.warn("School profile sync failed:", syncErr);
      }
      setSettings(updated);
      success("Settings Saved", "School branding and receipt configuration updated successfully.");
    } catch (err: any) {
      console.error("Failed to update receipt settings:", err);
      toastError("Save Failed", err?.message || "Unable to save receipt settings.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AppShell>
      <div style={{ maxWidth: "880px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* Header */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem 1.5rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div>
            <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
              School Branding & Receipt Configuration
            </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              Customize official institutional details, logos, thermal printer widths, and footer notes on printed receipts.
            </p>
          </div>
        </div>

        {/* Settings Navigation Tabs */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.5rem",
          }}
        >
          <a
            href="/settings/appearance"
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "transparent",
              color: "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <span>Appearance & Theme</span>
          </a>

          <a
            href="/settings/receipt"
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-primary)",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: "0.85rem",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <FileText size={15} />
            <span>School Branding & Receipts</span>
          </a>
        </div>

        {/* Settings Form */}
        <form onSubmit={handleSubmit}>
          <Card>
            <CardHeader
              title={
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <Building size={18} color="var(--color-primary)" />
                  <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
                    Institutional Information
                  </span>
                </div>
              }
              subtitle="Printed at the top of all A4 and Thermal fee receipts."
            />

            <CardBody>
              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                
                {/* School Name */}
                <Input
                  label="School / Campus Name"
                  value={settings.school_name}
                  onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                  required
                  placeholder="e.g. The City Grammar School"
                />

                {/* Campus Address */}
                <Input
                  label="Campus Address"
                  value={settings.school_address}
                  onChange={(e) => setSettings({ ...settings, school_address: e.target.value })}
                  placeholder="e.g. Civil Lines, Near Cantt Road, Lahore"
                />

                {/* Grid for Contact */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
                  <Input
                    label="Contact Phone Numbers"
                    value={settings.school_phone}
                    onChange={(e) => setSettings({ ...settings, school_phone: e.target.value })}
                    placeholder="e.g. 042-35789123 / 0300-1234567"
                  />

                  <Input
                    label="Official Email (Optional)"
                    type="email"
                    value={settings.school_email || ""}
                    onChange={(e) => setSettings({ ...settings, school_email: e.target.value })}
                    placeholder="e.g. accounts@school.edu.pk"
                  />

                  <Input
                    label="Website (Optional)"
                    value={settings.school_website || ""}
                    onChange={(e) => setSettings({ ...settings, school_website: e.target.value })}
                    placeholder="e.g. www.school.edu.pk"
                  />
                </div>

                {/* Logo Uploader */}
                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.4rem" }}>
                    School Logo
                  </label>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "1.25rem",
                      padding: "1rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px dashed var(--color-border)",
                      backgroundColor: "var(--color-surface)",
                    }}
                  >
                    {/* Logo Preview */}
                    <div
                      style={{
                        width: "60px",
                        height: "60px",
                        borderRadius: "var(--radius-xs)",
                        backgroundColor: "#FFFFFF",
                        border: "1px solid var(--color-border)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        flexShrink: 0,
                      }}
                    >
                      {settings.logo_data_url ? (
                        <img
                          src={settings.logo_data_url}
                          alt="School Logo Preview"
                          style={{ width: "100%", height: "100%", objectFit: "contain" }}
                        />
                      ) : (
                        <GraduationCap size={28} color="var(--color-text-secondary)" />
                      )}
                    </div>

                    {/* Action buttons */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                      <div style={{ display: "flex", gap: "0.5rem" }}>
                        <label
                          style={{
                            padding: "0.4rem 0.8rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "#FFFFFF",
                            border: "1px solid var(--color-border)",
                            color: "var(--color-text)",
                            fontSize: "0.78125rem",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                          }}
                        >
                          <Upload size={14} />
                          <span>{settings.logo_data_url ? "Change Logo" : "Upload Logo"}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            onChange={handleLogoUpload}
                            style={{ display: "none" }}
                          />
                        </label>

                        {settings.logo_data_url && (
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            style={{
                              padding: "0.4rem 0.8rem",
                              borderRadius: "var(--radius-xs)",
                              backgroundColor: "#FEF2F2",
                              border: "1px solid #FECACA",
                              color: "#DC2626",
                              fontSize: "0.78125rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.35rem",
                            }}
                          >
                            <Trash2 size={14} />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      <span style={{ fontSize: "0.725rem", color: "var(--color-text-muted)" }}>
                        PNG, JPG, WebP, or SVG up to 2MB. Clear background recommended.
                      </span>
                      {logoError && (
                        <span style={{ fontSize: "0.725rem", color: "var(--color-error)", fontWeight: 600 }}>
                          {logoError}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Note & Thermal Width */}
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "1rem" }}>
                  <Input
                    label="Receipt Footer Note"
                    value={settings.receipt_footer}
                    onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })}
                    helperText="Printed at the bottom of fee receipts"
                  />

                  <Select
                    label="Default Thermal Width"
                    value={settings.thermal_width}
                    onChange={(e) => setSettings({ ...settings, thermal_width: e.target.value as "80mm" | "58mm" })}
                    options={[
                      { value: "80mm", label: "80mm (Standard POS)" },
                      { value: "58mm", label: "58mm (Compact POS)" },
                    ]}
                  />
                </div>

              </div>
            </CardBody>

            <CardFooter>
              <div style={{ display: "flex", justifyContent: "flex-end", width: "100%" }}>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  icon={<Save size={16} />}
                  isLoading={isSaving}
                >
                  Save Branding Settings
                </Button>
              </div>
            </CardFooter>
          </Card>
        </form>

      </div>
    </AppShell>
  );
}
