"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  getWhatsAppSettings,
  getStudentDues,
  getStudentById,
  getStudentOutstandingFees,
  prepareWhatsAppReminder,
} from "@/lib/api";
import { WhatsAppSettings, WhatsAppReminderResponse } from "@/types/whatsapp";
import { Student } from "@/types/student";
import { StudentDuesItem } from "@/types/dues";
import { StudentOutstandingSummary } from "@/types/payment";
import { formatCurrency } from "@/lib/formatters";
import { openWhatsAppChat } from "@/lib/whatsapp";
import {
  MessageSquare,
  Search,
  User,
  Phone,
  Settings,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  Sparkles,
  ArrowRight,
  ExternalLink,
  RotateCcw,
  Info,
  Check,
  Send,
  ShieldAlert,
} from "lucide-react";

export default function WhatsAppWorkspacePage() {
  const { canSendWhatsApp, isLoading: isAuthLoading } = useAuth();
  const { success: showSuccessToast, error: showErrorToast } = useToast();


  // WhatsApp Configuration State
  const [settings, setSettings] = useState<WhatsAppSettings | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState<boolean>(true);

  // Student Search State (Filtered exclusively to students with outstanding dues)
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchResults, setSearchResults] = useState<StudentDuesItem[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Selected Student State
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [outstandingData, setOutstandingData] = useState<StudentOutstandingSummary | null>(null);
  const [isLoadingOutstanding, setIsLoadingOutstanding] = useState<boolean>(false);

  // Reminder Preparation & Preview State
  const [isPreparing, setIsPreparing] = useState<boolean>(false);
  const [preparedReminder, setPreparedReminder] = useState<WhatsAppReminderResponse | null>(null);
  const [whatsappOpened, setWhatsappOpened] = useState<boolean>(false);

  // Load WhatsApp Settings on mount
  useEffect(() => {
    let isMounted = true;
    setIsLoadingSettings(true);

    getWhatsAppSettings()
      .then((data) => {
        if (isMounted) setSettings(data);
      })
      .catch((err) => {
        console.error("Failed to load WhatsApp settings:", err);
        showErrorToast("Unable to load WhatsApp configuration. Please try again.");
      })
      .finally(() => {
        if (isMounted) setIsLoadingSettings(false);
      });

    return () => {
      isMounted = false;
    };
  }, [showErrorToast]);

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced search for students WITH OUTSTANDING DUES ONLY
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    // Prevent re-opening dropdown if searchTerm matches the already selected student
    if (
      selectedStudent &&
      searchTerm.trim() === `${selectedStudent.first_name} ${selectedStudent.last_name || ""} (${selectedStudent.student_id})`.trim()
    ) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        // getStudentDues strictly fetches students with current dues > 0
        const res = await getStudentDues({ search: searchTerm.trim(), page_size: 8 });
        setSearchResults(res.items);
        setShowDropdown(true);
      } catch (err) {
        console.error("Student dues search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm, selectedStudent]);

  // Handle student selection from dues results
  const handleSelectStudent = async (dueItem: StudentDuesItem) => {
    setPreparedReminder(null);
    setWhatsappOpened(false);
    setShowDropdown(false);
    setSearchTerm(`${dueItem.student_name} (${dueItem.student_id_code})`.trim());

    try {
      setIsLoadingOutstanding(true);
      const [fullStudent, dues] = await Promise.all([
        getStudentById(dueItem.student_id),
        getStudentOutstandingFees(dueItem.student_id),
      ]);
      setSelectedStudent(fullStudent);
      setOutstandingData(dues);
    } catch (err) {
      console.error("Failed to fetch student details and dues:", err);
      showErrorToast("Failed to load student details. Please try again.");
    } finally {
      setIsLoadingOutstanding(false);
    }
  };


  // Clear selected student
  const handleClearSelection = () => {
    setSelectedStudent(null);
    setOutstandingData(null);
    setPreparedReminder(null);
    setWhatsappOpened(false);
    setSearchTerm("");
  };

  // Step 1: Prepare Fee Reminder Message Preview
  const handlePrepareReminder = async () => {
    if (!selectedStudent || isPreparing) return;

    if (!settings?.is_enabled) {
      showErrorToast("WhatsApp communication is currently disabled in Settings.");
      return;
    }

    if (!selectedStudent.guardian_phone || !selectedStudent.guardian_phone.trim()) {
      showErrorToast("No guardian WhatsApp number is saved for this student.");
      return;
    }

    setIsPreparing(true);
    try {
      const response = await prepareWhatsAppReminder({
        student_id: selectedStudent.id,
      });

      setPreparedReminder(response);
      setWhatsappOpened(false);
      showSuccessToast("Fee reminder prepared. Review the message preview below.");
    } catch (err: any) {
      console.error("Failed to prepare WhatsApp reminder:", err);
      const friendlyMsg =
        err?.detail ||
        err?.message ||
        "Unable to prepare the WhatsApp message. Please check the student's guardian phone number.";
      showErrorToast("Reminder Preparation Failed", friendlyMsg);
      // Student selection state remains intact on error
    } finally {
      setIsPreparing(false);
    }
  };

  // Step 2: Open WhatsApp with Pre-filled URL
  const handleOpenWhatsApp = () => {
    if (!preparedReminder?.whatsapp_url) {
      showErrorToast("No prepared WhatsApp message found. Please click 'Prepare Reminder' first.");
      return;
    }

    const success = openWhatsAppChat(preparedReminder.whatsapp_url);
    if (success) {
      setWhatsappOpened(true);
      showSuccessToast("WhatsApp opened. Review the message and press Send in WhatsApp.");
    } else {
      showErrorToast(
        "We couldn't open WhatsApp. Please make sure WhatsApp or a supported browser is available."
      );
    }
  };

  const isConfigured = !!(settings?.school_whatsapp_number && settings.school_whatsapp_number.trim());
  const isFeatureEnabled = settings?.is_enabled ?? true;
  const currentDuesAmount = outstandingData?.total_outstanding ?? selectedStudent?.monthly_fee ?? 0;
  const hasZeroDues = outstandingData !== null && currentDuesAmount <= 0.01;

  if (!isAuthLoading && !canSendWhatsApp) {
    return (
      <AppShell>
        <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
          <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
            <ShieldAlert size={28} />
          </div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
            Access Restricted
          </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
            Your account has a <strong>Viewer</strong> role and does not have permission to send WhatsApp fee reminders.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* ── Page Header & Configuration Status Bar ── */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
            background: "#FFFFFF",
            padding: "1.25rem 1.5rem",
            borderRadius: "var(--radius-lg)",
            border: "1px solid var(--color-border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "var(--radius-md)",
                background: "#ECFDF5",
                color: "#059669",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <MessageSquare size={22} />
            </div>
            <div>
              <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--color-text)", lineHeight: 1.2 }}>
                WhatsApp Communication
              </h1>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.15rem" }}>
                Prepare and review student fee reminder messages for parents through WhatsApp.
              </p>
            </div>
          </div>

          {/* Configuration Badge & Quick Link */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            {!isLoadingSettings && (
              <>
                {!isFeatureEnabled ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.35rem",
                      padding: "4px 10px",
                      borderRadius: "9999px",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      background: "#FEF2F2",
                      color: "#DC2626",
                      border: "1px solid #FECACA",
                    }}
                  >
                    <AlertCircle size={13} />
                    WhatsApp Disabled
                  </span>
                ) : isConfigured ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.35rem",
                      padding: "4px 10px",
                      borderRadius: "9999px",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      background: "#ECFDF5",
                      color: "#047857",
                      border: "1px solid #A7F3D0",
                    }}
                  >
                    <CheckCircle2 size={13} />
                    Configured ({settings?.school_whatsapp_number})
                  </span>
                ) : (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.35rem",
                      padding: "4px 10px",
                      borderRadius: "9999px",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      background: "#FFFBEB",
                      color: "#B45309",
                      border: "1px solid #FDE68A",
                    }}
                  >
                    <Info size={13} />
                    Configuration Incomplete
                  </span>
                )}
              </>
            )}

            <Link href="/settings/whatsapp">
              <Button variant="outline" size="sm" icon={<Settings size={14} />}>
                Configure
              </Button>
            </Link>
          </div>
        </div>

        {/* ── Notice Banner if Disabled ── */}
        {!isLoadingSettings && !isFeatureEnabled && (
          <div
            style={{
              padding: "1rem 1.25rem",
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <AlertCircle size={18} color="#DC2626" />
              <div style={{ fontSize: "0.875rem", color: "#991B1B" }}>
                <strong>WhatsApp communication is currently disabled.</strong> Enable it in Settings to allow staff to generate fee reminder shortcuts.
              </div>
            </div>
            <Link href="/settings/whatsapp">
              <Button variant="outline" size="sm">
                Enable in Settings
              </Button>
            </Link>
          </div>
        )}

        {/* ── Main Workspace Card ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "1.5rem" }}>
          <Card>
            <CardHeader
              title="Student Fee Lookup & Reminder Dispatch"
              subtitle="Search and select an enrolled student to view their outstanding ledger balance and prepare a WhatsApp message."
            />
            <CardBody>
              <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
                
                {/* Search Bar Container */}
                <div ref={searchContainerRef} style={{ position: "relative", maxWidth: "600px", width: "100%" }}>
                  <Input
                    label="Search Student with Pending Dues"
                    placeholder="Search by student name, admission number (e.g. ST-001), or guardian phone..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onFocus={() => {
                      if (searchResults.length > 0) setShowDropdown(true);
                    }}
                    leftIcon={<Search size={16} />}
                    helperText="Only students with pending / outstanding fee dues are retrieved."
                  />

                  {/* Dropdown Results */}
                  {showDropdown && (
                    <div
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        backgroundColor: "#FFFFFF",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        boxShadow: "var(--shadow-lg)",
                        zIndex: 50,
                        marginTop: "4px",
                        maxHeight: "280px",
                        overflowY: "auto",
                      }}
                    >
                      {isSearching ? (
                        <div style={{ padding: "1rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                          Searching students with outstanding dues...
                        </div>
                      ) : searchResults.length === 0 ? (
                        <div style={{ padding: "1rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                          No students with outstanding fee dues found.
                        </div>
                      ) : (
                        searchResults.map((st) => (
                          <div
                            key={st.student_id}
                            onClick={() => handleSelectStudent(st)}
                            style={{
                              padding: "0.75rem 1rem",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              borderBottom: "1px solid var(--color-border)",
                              cursor: "pointer",
                              transition: "background 0.1s ease",
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#FFFFFF")}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                              <div
                                style={{
                                  width: "34px",
                                  height: "34px",
                                  borderRadius: "50%",
                                  background: "var(--color-secondary)",
                                  color: "var(--color-primary)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "0.825rem",
                                  fontWeight: 700,
                                }}
                              >
                                {st.student_name.charAt(0)}
                              </div>
                              <div>
                                <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)" }}>
                                  {st.student_name}
                                </div>
                                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                  ID: <strong>{st.student_id_code}</strong> • Class: {st.class_name} • Parent: {st.father_name}
                                </div>
                              </div>
                            </div>
                            <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px" }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "2px 8px",
                                  borderRadius: "4px",
                                  background: "#FEF2F2",
                                  color: "#DC2626",
                                  border: "1px solid #FECACA",
                                  fontSize: "0.75rem",
                                  fontWeight: 700,
                                }}
                              >
                                {st.formatted_total_outstanding} Due
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                </div>

                {/* ── Student Summary & Reminder Workflow ── */}
                {selectedStudent ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                    
                    {/* Student Info Card */}
                    <div
                      style={{
                        background: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-lg)",
                        padding: "1.5rem",
                        display: "flex",
                        flexDirection: "column",
                        gap: "1.25rem",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                          <div
                            style={{
                              width: "48px",
                              height: "48px",
                              borderRadius: "50%",
                              background: "var(--color-primary)",
                              color: "#FFFFFF",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "1.2rem",
                              fontWeight: 700,
                            }}
                          >
                            {selectedStudent.first_name.charAt(0)}
                          </div>
                          <div>
                            <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--color-text)" }}>
                              {selectedStudent.first_name} {selectedStudent.last_name || ""}
                            </div>
                            <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.15rem" }}>
                              Admission ID: <strong>{selectedStudent.student_id}</strong> • Class: <strong>{selectedStudent.class_name} {selectedStudent.section ? `(${selectedStudent.section})` : ""}</strong>
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleClearSelection}
                        >
                          Clear Selection
                        </Button>
                      </div>

                      {/* Contact & Dues Grid */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                          gap: "1rem",
                          paddingTop: "0.5rem",
                          borderTop: "1px solid var(--color-border)",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                            Father / Guardian
                          </div>
                          <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--color-text)", marginTop: "0.2rem" }}>
                            {selectedStudent.father_name || "—"}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                            Guardian WhatsApp Phone
                          </div>
                          <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--color-text)", marginTop: "0.2rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                            <Phone size={14} color="var(--color-text-secondary)" />
                            {selectedStudent.guardian_phone || (
                              <span style={{ color: "var(--color-error)", fontSize: "0.8125rem" }}>
                                Not recorded
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                            Outstanding Balance
                          </div>
                          <div
                            style={{
                              fontSize: "1.125rem",
                              fontWeight: 700,
                              color: outstandingData && outstandingData.total_outstanding > 0 ? "var(--color-error)" : "var(--color-success)",
                              marginTop: "0.2rem",
                            }}
                          >
                            {isLoadingOutstanding
                              ? "Calculating dues..."
                              : outstandingData
                              ? formatCurrency(outstandingData.total_outstanding)
                              : formatCurrency(selectedStudent.monthly_fee)}
                          </div>
                        </div>
                      </div>

                      {/* Action Button Bar */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: "1rem",
                          paddingTop: "0.75rem",
                          borderTop: "1px solid var(--color-border)",
                        }}
                      >
                        <div>
                          {hasZeroDues ? (
                            <div style={{ fontSize: "0.8125rem", color: "#047857", fontWeight: 600, display: "flex", alignItems: "center", gap: "0.35rem" }}>
                              <CheckCircle2 size={15} color="#059669" />
                              This student has no outstanding fee dues.
                            </div>
                          ) : !selectedStudent.guardian_phone ? (
                            <div style={{ fontSize: "0.8125rem", color: "var(--color-error)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                              <AlertCircle size={15} />
                              No guardian phone number saved for this student.
                            </div>
                          ) : null}
                        </div>

                        <Button
                          type="button"
                          variant="primary"
                          size="md"
                          icon={<MessageSquare size={16} />}
                          isLoading={isPreparing}
                          disabled={isPreparing || !isFeatureEnabled || !selectedStudent.guardian_phone}
                          onClick={handlePrepareReminder}
                        >
                          {isPreparing ? "Preparing Reminder..." : "Send Fee Reminder"}
                        </Button>
                      </div>
                    </div>

                    {/* ── Message Preview Box ── */}
                    {preparedReminder && (
                      <div
                        style={{
                          background: "#FFFFFF",
                          border: "1px solid var(--color-border)",
                          borderRadius: "var(--radius-lg)",
                          padding: "1.5rem",
                          boxShadow: "var(--shadow-sm)",
                          display: "flex",
                          flexDirection: "column",
                          gap: "1.25rem",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                            <div
                              style={{
                                width: "28px",
                                height: "28px",
                                borderRadius: "var(--radius-sm)",
                                background: "#ECFDF5",
                                color: "#059669",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <MessageSquare size={16} />
                            </div>
                            <span style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)" }}>
                              Message Preview
                            </span>
                          </div>
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                            Destination: <strong>+{preparedReminder.normalized_phone}</strong>
                          </span>
                        </div>

                        <div
                          style={{
                            background: "#F8FAFC",
                            border: "1px solid #E2E8F0",
                            borderRadius: "var(--radius-md)",
                            padding: "1.25rem",
                            fontSize: "0.875rem",
                            color: "var(--color-text)",
                            whiteSpace: "pre-wrap",
                            lineHeight: 1.6,
                            fontFamily: "inherit",
                          }}
                        >
                          {preparedReminder.formatted_message}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "1rem",
                            paddingTop: "0.5rem",
                            borderTop: "1px solid var(--color-border)",
                          }}
                        >
                          <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                            {whatsappOpened ? (
                              <span style={{ color: "#047857", fontWeight: 600, display: "flex", alignItems: "center", gap: "0.35rem" }}>
                                <Check size={15} color="#059669" />
                                WhatsApp opened. Review the pre-filled message and press Send in WhatsApp.
                              </span>
                            ) : (
                              "Clicking 'Open WhatsApp' will launch WhatsApp with this message pre-filled."
                            )}
                          </div>

                          <Button
                            type="button"
                            variant="primary"
                            size="md"
                            icon={<ExternalLink size={16} />}
                            style={{
                              backgroundColor: "#059669",
                              borderColor: "#047857",
                            }}
                            onClick={handleOpenWhatsApp}
                          >
                            Open WhatsApp
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (

                  /* Empty State */
                  <div
                    style={{
                      padding: "3.5rem 2rem",
                      textAlign: "center",
                      background: "var(--color-surface)",
                      borderRadius: "var(--radius-lg)",
                      border: "1px dashed var(--color-border)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        borderRadius: "50%",
                        background: "var(--color-secondary)",
                        color: "var(--color-primary)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <User size={22} />
                    </div>
                    <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--color-text)" }}>
                      No student selected
                    </div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "380px", lineHeight: 1.4 }}>
                      Search for a student using their name, admission ID, or parent phone number to view their fee profile and prepare a WhatsApp reminder.
                    </div>
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
