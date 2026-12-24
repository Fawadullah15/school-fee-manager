"use client";

import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { getSchoolProfile } from "@/lib/api";
import {
  Info,
  Building2,
  ExternalLink,
  MessageCircle,
  MapPin,
  Laptop,
  Database,
  HardDrive,
  CloudUpload,
  Shield,
  School,
  FileText,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import Link from "next/link";

export default function AboutSoftwarePage() {
  const [schoolName, setSchoolName] = useState<string | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);

  const fetchProfile = async () => {
    try {
      setIsLoadingProfile(true);
      const profile = await getSchoolProfile();
      if (profile?.school_name && profile.school_name.trim() !== "") {
        setSchoolName(profile.school_name.trim());
      } else {
        setSchoolName(null);
      }
    } catch (err) {
      console.error("Failed to load school profile:", err);
      setSchoolName(null);
    } finally {
      setIsLoadingProfile(false);
    }
  };

  useEffect(() => {
    fetchProfile();

    const handleProfileUpdate = (e: any) => {
      if (e?.detail?.school_name !== undefined) {
        setSchoolName(e.detail.school_name.trim() || null);
      } else {
        fetchProfile();
      }
    };

    window.addEventListener("school-profile-updated", handleProfileUpdate);
    return () => {
      window.removeEventListener("school-profile-updated", handleProfileUpdate);
    };
  }, []);

  return (
    <AppShell>
      <SettingsPageShell
        title="About & Software Information"
        description="Software identity, product information, developer attribution, institutional profile, and support channels."
        icon={<Info size={24} color="#fff" />}
        accentColor="#475569"
        accentBg="#F1F5F9"
        tag="System"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem", maxWidth: "960px" }}>
          
          {/* ── 1. Software Identity Banner ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "1.25rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "14px",
                  backgroundColor: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#FFFFFF",
                  boxShadow: "0 4px 12px rgba(37, 99, 235, 0.25)",
                  flexShrink: 0,
                }}
              >
                <Sparkles size={28} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                  <h2 style={{ fontSize: "1.4rem", fontWeight: 800, margin: 0, color: "var(--color-text)", letterSpacing: "-0.02em" }}>
                    School Fee Manager
                  </h2>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      backgroundColor: "var(--color-secondary)",
                      color: "var(--color-primary)",
                      padding: "0.2rem 0.65rem",
                      borderRadius: "var(--radius-full)",
                      border: "1px solid rgba(37, 99, 235, 0.2)",
                    }}
                  >
                    v1.0.0
                  </span>
                </div>
                <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", margin: "0.3rem 0 0", fontWeight: 500 }}>
                  School Fee Management System
                </p>
              </div>
            </div>
          </div>

          {/* ── 2. About the Software ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.85rem" }}>
              <Info size={18} color="var(--color-primary)" />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                About the Software
              </h3>
            </div>
            <p style={{ fontSize: "0.9rem", color: "var(--color-text-secondary)", lineHeight: 1.6, margin: 0 }}>
              School Fee Manager is an offline-first school fee management system designed to simplify student management, fee collection, payment tracking, receipts, dues, and financial reporting.
            </p>
          </div>

          {/* ── 3. School Information ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <School size={18} color="var(--color-primary)" />
                <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                  School Information
                </h3>
              </div>
              <Link
                href="/settings/profile"
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "var(--color-primary)",
                  textDecoration: "none",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.25rem",
                }}
              >
                Configure in Profile <ExternalLink size={12} />
              </Link>
            </div>

            <div
              style={{
                padding: "1.25rem 1.5rem",
                backgroundColor: "var(--color-surface)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "center",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "10px",
                  backgroundColor: "var(--color-primary-light, #EFF6FF)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--color-primary)",
                  flexShrink: 0,
                }}
              >
                <Building2 size={22} />
              </div>
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>
                  School Name
                </span>
                <strong style={{ fontSize: "1.05rem", color: schoolName ? "var(--color-text)" : "var(--color-text-muted)", fontWeight: 700 }}>
                  {isLoadingProfile ? "Loading..." : schoolName || "School name not configured"}
                </strong>
              </div>
            </div>
          </div>

          {/* ── 4. Product Information ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
              <Laptop size={18} color="var(--color-primary)" />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                Product Information
              </h3>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  padding: "1rem 1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.875rem",
                }}
              >
                <Laptop size={18} color="var(--color-text-muted)" />
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Application
                  </span>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                    Desktop Application
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: "1rem 1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.875rem",
                }}
              >
                <Database size={18} color="var(--color-text-muted)" />
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Database
                  </span>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                    SQLite
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: "1rem 1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.875rem",
                }}
              >
                <Shield size={18} color="var(--color-text-muted)" />
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Architecture
                  </span>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                    Offline-first
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: "1rem 1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.875rem",
                }}
              >
                <HardDrive size={18} color="var(--color-text-muted)" />
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Data Storage
                  </span>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                    Local
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: "1rem 1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.875rem",
                  gridColumn: "1 / -1",
                }}
              >
                <CloudUpload size={18} color="var(--color-text-muted)" />
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Backup
                  </span>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                    Local + Google Drive (when Google Drive backup is configured)
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* ── 5. Developed By ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
              <Building2 size={18} color="var(--color-primary)" />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                Developed By
              </h3>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              {/* Company & Website & Location */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "1rem",
                }}
              >
                <div
                  style={{
                    padding: "1rem 1.25rem",
                    backgroundColor: "var(--color-surface)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Company Name
                  </span>
                  <strong style={{ fontSize: "1rem", color: "var(--color-text)" }}>
                    QuantumAi
                  </strong>
                </div>

                <div
                  style={{
                    padding: "1rem 1.25rem",
                    backgroundColor: "var(--color-surface)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Website
                  </span>
                  <a
                    href="https://quantumai-snowy.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: "0.875rem",
                      fontWeight: 600,
                      color: "var(--color-primary)",
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.35rem",
                      marginTop: "0.2rem",
                    }}
                  >
                    quantumai-snowy.vercel.app <ExternalLink size={13} />
                  </a>
                </div>

                <div
                  style={{
                    padding: "1rem 1.25rem",
                    backgroundColor: "var(--color-surface)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block" }}>
                    Location
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginTop: "0.2rem" }}>
                    <MapPin size={15} color="var(--color-text-muted)" />
                    <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                      Peshawar
                    </strong>
                  </div>
                </div>
              </div>

              {/* Contacts / WhatsApp Links */}
              <div>
                <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.75rem" }}>
                  Direct Contacts (WhatsApp Supported)
                </span>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: "0.875rem",
                  }}
                >
                  <a
                    href="https://wa.me/923463389925"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0.875rem 1.25rem",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      textDecoration: "none",
                      transition: "border-color 0.15s, background-color 0.15s",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "#059669";
                      e.currentTarget.style.backgroundColor = "rgba(5, 150, 105, 0.04)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "var(--color-border)";
                      e.currentTarget.style.backgroundColor = "var(--color-surface)";
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "0.875rem", color: "var(--color-text)", display: "block" }}>
                        Fahad Khan
                      </strong>
                      <span style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                        03463389925
                      </span>
                    </div>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        color: "#059669",
                        backgroundColor: "#ECFDF5",
                        padding: "0.3rem 0.6rem",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </span>
                  </a>

                  <a
                    href="https://wa.me/923141976210"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0.875rem 1.25rem",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      textDecoration: "none",
                      transition: "border-color 0.15s, background-color 0.15s",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "#059669";
                      e.currentTarget.style.backgroundColor = "rgba(5, 150, 105, 0.04)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "var(--color-border)";
                      e.currentTarget.style.backgroundColor = "var(--color-surface)";
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "0.875rem", color: "var(--color-text)", display: "block" }}>
                        Fawadullah Imraj
                      </strong>
                      <span style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                        03141976210
                      </span>
                    </div>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        color: "#059669",
                        backgroundColor: "#ECFDF5",
                        padding: "0.3rem 0.6rem",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </span>
                  </a>
                </div>
              </div>

              {/* Prominent WhatsApp Contact Instruction */}
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "0.75rem",
                  padding: "0.875rem 1.25rem",
                  backgroundColor: "#FFFBEB",
                  border: "1px solid #FDE68A",
                  borderRadius: "var(--radius-md)",
                  color: "#92400E",
                }}
              >
                <AlertCircle size={18} color="#D97706" style={{ flexShrink: 0, marginTop: "2px" }} />
                <div style={{ fontSize: "0.8125rem", lineHeight: 1.5 }}>
                  <strong>Important Notice:</strong> Please contact us through <strong>WhatsApp first</strong>. Please do not call directly unless it is an emergency.
                </div>
              </div>
            </div>
          </div>

          {/* ── 6. Support ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.85rem" }}>
              <MessageCircle size={18} color="#059669" />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                Support
              </h3>
            </div>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", marginBottom: "1.25rem", lineHeight: 1.5 }}>
              For technical queries, data recovery assistance, or feature requests, please reach out via WhatsApp or visit our website.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  padding: "1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.75rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)" }}>
                    WhatsApp Support
                  </span>
                  <span style={{ fontSize: "0.7rem", color: "#059669", backgroundColor: "#ECFDF5", padding: "1px 6px", borderRadius: "4px", fontWeight: 600 }}>
                    Recommended
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  <a
                    href="https://wa.me/923463389925"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--color-primary)",
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.35rem",
                    }}
                  >
                    <MessageCircle size={13} color="#059669" /> 03463389925 — Fahad Khan
                  </a>
                  <a
                    href="https://wa.me/923141976210"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: "0.8125rem",
                      color: "var(--color-primary)",
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.35rem",
                    }}
                  >
                    <MessageCircle size={13} color="#059669" /> 03141976210 — Fawadullah Imraj
                  </a>
                </div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                  Please WhatsApp us first.
                </span>
              </div>

              <div
                style={{
                  padding: "1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                    Online Portal
                  </span>
                  <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0 }}>
                    Visit our official portal for documentation, product updates, and information.
                  </p>
                </div>
                <a
                  href="https://quantumai-snowy.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "var(--color-primary)",
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                  }}
                >
                  Visit Website <ExternalLink size={13} />
                </a>
              </div>
            </div>
          </div>

          {/* ── 7. Legal ── */}
          <div
            style={{
              background: "var(--color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-lg)",
              padding: "1.75rem 2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
              <FileText size={18} color="var(--color-primary)" />
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                Legal
              </h3>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <div
                style={{
                  padding: "1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <strong style={{ fontSize: "0.875rem", color: "var(--color-text)", display: "block", marginBottom: "0.25rem" }}>
                  Privacy Policy
                </strong>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", lineHeight: 1.5, margin: 0 }}>
                  School Fee Manager operates offline-first. All student records, fee vouchers, payment transactions, and accounting history are stored locally on your institution&apos;s computer. No telemetry, student profiles, or financial transactions are collected or transmitted to external servers. When Google Drive backup is configured, database snapshots are synced directly to your designated Google Drive folder via Google Drive for Desktop without passing through QuantumAi servers.
                </p>
              </div>

              <div
                style={{
                  padding: "1.25rem",
                  backgroundColor: "var(--color-surface)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.85rem",
                }}
              >
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)", display: "block", marginBottom: "0.25rem" }}>
                    Terms of Use
                  </strong>
                  <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", lineHeight: 1.5, margin: 0 }}>
                    This software is licensed for institutional fee accounting and student billing management. Redistribution, reverse engineering, or unauthorized sublicensing of this software without explicit permission from QuantumAi is strictly prohibited.
                  </p>
                </div>

                <div
                  style={{
                    paddingTop: "0.75rem",
                    borderTop: "1px solid var(--color-border)",
                  }}
                >
                  <strong style={{ fontSize: "0.8125rem", color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                    Data Backup and Loss
                  </strong>
                  <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", lineHeight: 1.5, margin: 0 }}>
                    QuantumAi takes reasonable measures to help protect your school data through the software&apos;s local backup and, where configured, cloud backup features. However, users are responsible for ensuring that backups are properly configured, successfully completed, available, and periodically verified. QuantumAi is not responsible for loss, corruption, or inability to recover school data resulting from user actions, failure to maintain or verify backups, hardware or software failure, operating-system issues, database corruption, third-party cloud-service failures, or other circumstances beyond our reasonable control.
                  </p>
                </div>
              </div>


              <div
                style={{
                  paddingTop: "0.5rem",
                  borderTop: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  fontSize: "0.75rem",
                  color: "var(--color-text-muted)",
                }}
              >
                <span>© 2026 QuantumAi. All rights reserved.</span>
                <span>Licensed for Institutional Use</span>
              </div>
            </div>
          </div>

        </div>
      </SettingsPageShell>
    </AppShell>
  );
}


