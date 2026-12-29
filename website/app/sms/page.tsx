"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  getSMSHardwareStatus,
  getSMSSettings,
  getSMSTemplates,
  getStudentDues,
  getSchoolClasses,
  getStudents,
  getStudentOutstandingFees,
  getSchoolProfile,
  bulkDispatchSMS,
  getSMSMessages,
  retryAllFailedSMS,
} from "@/lib/api";
import { SMSHardwareStatus, SMSSettings, SMSTemplate } from "@/types/sms";
import { StudentDuesItem } from "@/types/dues";
import { Student } from "@/types/student";
import { SchoolClass } from "@/types/academic";
import { StudentOutstandingSummary } from "@/types/payment";
import { formatCurrency } from "@/lib/formatters";
import {
  MessageSquare,
  Search,
  Radio,
  Users,
  Layers,
  User,
  Phone,
  AlertCircle,
  CheckCircle2,
  Settings,
  Send,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Info,
  ShieldAlert,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type RecipientMode = "all_defaulters" | "specific_class" | "individual_student";

export default function SMSManagementPage() {
  const { language, tl , tlf } = useLanguage();
  const { canSendWhatsApp, isLoading: isAuthLoading } = useAuth();

  const { success: showSuccessToast, error: showErrorToast } = useToast();

  // 1. Hardware & Global Config State
  const [hardwareStatus, setHardwareStatus] = useState<SMSHardwareStatus | null>(null);
  const [settings, setSettings] = useState<SMSSettings | null>(null);
  const [templates, setTemplates] = useState<SMSTemplate[]>([]);
  const [schoolName, setSchoolName] = useState<string>("School Administration");
  const [schoolPhone, setSchoolPhone] = useState<string>("");
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);

  // 2. Recipient Mode Selection State
  const [recipientMode, setRecipientMode] = useState<RecipientMode>("all_defaulters");

  // 3. Classes State (for Specific Class mode)
  const [classesList, setClassesList] = useState<SchoolClass[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("");

  // 4. Bulk Dues Recipients State (for All Defaulters & Specific Class)
  const [duesList, setDuesList] = useState<StudentDuesItem[]>([]);
  const [isLoadingDues, setIsLoadingDues] = useState<boolean>(false);
  const [duesPage, setDuesPage] = useState<number>(1);
  const pageSize = 10;

  // 5. Individual Student Search State
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentOutstanding, setStudentOutstanding] = useState<StudentOutstandingSummary | null>(null);
  const [isLoadingStudentDues, setIsLoadingStudentDues] = useState<boolean>(false);

  // 6. Message Body State
  const [messageTemplate, setMessageTemplate] = useState<string>(
    "Assalam-o-Alaikum,\nDear {father_name}, this is a reminder regarding outstanding dues for {student_name} ({class}). Total outstanding balance: Rs. {remaining_amount}. Kindly clear at earliest convenience. - {school_name}"
  );

  // 7. Sending Engine & Progress State
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [sendingProgress, setSendingProgress] = useState<{
    current: number;
    total: number;
    percent: number;
  } | null>(null);
  const [dispatchResult, setDispatchResult] = useState<{
    success: boolean;
    sentCount: number;
    failedCount: number;
    pendingCount: number;
    skippedCount: number;
    interrupted?: boolean;
    message: string;
  } | null>(null);

  // 8. Recent Sending Status Records State
  const [recentMessages, setRecentMessages] = useState<any[]>([]);
  const [queueMetrics, setQueueMetrics] = useState<{
    sent: number;
    failed: number;
    pending: number;
    total: number;
  }>({ sent: 0, failed: 0, pending: 0, total: 0 });

  // Load Initial Hardware Status, Settings, Templates, Classes, and School Profile
  useEffect(() => {
    let isMounted = true;
    setIsLoadingInitial(true);

    Promise.all([
      getSMSHardwareStatus().catch(() => null),
      getSMSSettings().catch(() => null),
      getSMSTemplates().catch(() => []),
      getSchoolClasses(true).catch(() => []),
      getSchoolProfile().catch(() => null),
    ])
      .then(([hw, st, tpls, cls, profile]) => {
        if (!isMounted) return;
        if (hw) setHardwareStatus(hw);
        if (st) setSettings(st);
        if (tpls && tpls.length > 0) {
          setTemplates(tpls);
          const reminderTpl = tpls.find((t: any) => t.template_type === "fee_reminder" || t.template_type === "overdue_alert");
          if (reminderTpl?.body_template) {
            setMessageTemplate(reminderTpl.body_template);
          }
        }
        if (cls) {
          setClassesList(cls);
          if (cls.length > 0) {
            setSelectedClass(cls[0].name);
          }
        }
        if (profile) {
          if (profile.school_name) setSchoolName(profile.school_name);
          if (profile.phone) setSchoolPhone(profile.phone);
        }
      })
      .catch((err) => {
        console.error("Failed to load SMS initial data:", err);
      })
      .finally(() => {
        if (isMounted) setIsLoadingInitial(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch Dues List based on Mode & Class
  const fetchDuesRecipients = useCallback(async () => {
    if (recipientMode === "individual_student") return;

    setIsLoadingDues(true);
    try {
      const res = await getStudentDues({
        status: "Active",
        class_name: recipientMode === "specific_class" ? selectedClass || undefined : undefined,
        page: 1,
        page_size: 1000, // retrieve active defaulters for current mode
      });
      // Filter strictly for positive outstanding balances
      const filtered = (res.items || []).filter((item) => item.outstanding_balance > 0);
      setDuesList(filtered);
      setDuesPage(1);
    } catch (err: any) {
      console.error("Failed to fetch dues recipients:", err);
      showErrorToast(tl("Unable to load student dues list. Please try again."));
    } finally {
      setIsLoadingDues(false);
    }
  }, [recipientMode, selectedClass, showErrorToast]);

  useEffect(() => {
    if (recipientMode !== "individual_student") {
      fetchDuesRecipients();
    }
  }, [recipientMode, selectedClass, fetchDuesRecipients]);

  // Debounced Student Search for Individual Student Mode
  useEffect(() => {
    if (recipientMode !== "individual_student") return;
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await getStudents({
          search: searchTerm.trim(),
          status: "Active",
          page_size: 8,
        });
        setSearchResults(response.items);
        setShowDropdown(true);
      } catch (err) {
        console.error(tl("Student search error:"), err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm, recipientMode]);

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

  // Handle Select Individual Student
  const handleSelectStudent = async (student: Student) => {
    setSelectedStudent(student);
    setShowDropdown(false);
    setSearchTerm(`${student.first_name} ${student.last_name || ""}`.trim());
    setIsLoadingStudentDues(true);

    try {
      const dues = await getStudentOutstandingFees(student.id);
      setStudentOutstanding(dues);
    } catch (err) {
      console.error("Failed to fetch student outstanding fees:", err);
      showErrorToast(tl("Unable to load student outstanding fees."));
    } finally {
      setIsLoadingStudentDues(false);
    }
  };

  // Handle Send SMS Dispatch
  const handleSendSMS = async () => {
    if (isSending || totalRecipientsCount === 0) return;

    setDispatchResult(null);

    // 1. GSM Hardware Connection Pre-Check
    try {
      const hw = await getSMSHardwareStatus();
      setHardwareStatus(hw);
      if (!hw.is_connected) {
        showErrorToast(tl("GSM module is disconnected. Please connect it from Settings."));
        return;
      }
    } catch (err) {
      showErrorToast(tl("GSM module is disconnected. Please connect it from Settings."));
      return;
    }

    if (!isEnabled) {
      showErrorToast(tl("SMS subsystem is disabled. Please enable it in Settings → GSM / SMS."));
      return;
    }

    // 2. Build Personalized Payloads
    type RecipientPayload = {
      phone: string;
      message: string;
      studentName: string;
      studentId: number;
    };

    const payloads: RecipientPayload[] = [];

    if (recipientMode === "individual_student") {
      if (!selectedStudent) return;
      if (!selectedStudent.guardian_phone || !selectedStudent.guardian_phone.trim()) {
        showErrorToast(tl("Guardian phone number is missing for the selected student."));
        return;
      }

      const dueAmount = studentOutstanding?.total_outstanding || 0;
      const replacements: Record<string, string> = {
        "{student_name}": `${selectedStudent.first_name} ${selectedStudent.last_name || ""}`.trim(),
        "{father_name}": selectedStudent.father_name || tl("Parent / Guardian"),
        "{class}": selectedStudent.class_name || "",
        "{class_name}": selectedStudent.class_name || "",
        "{fee_month}": tl("Current Month"),
        "{total_fee}": formatCurrency(dueAmount),
        "{paid_amount}": "0",
        "{remaining_amount}": formatCurrency(dueAmount),
        "{outstanding_amount}": formatCurrency(dueAmount),
        "{school_name}": schoolName,
        "{school_phone}": schoolPhone,
      };

      let rendered = messageTemplate;
      for (const [k, v] of Object.entries(replacements)) {
        rendered = rendered.replaceAll(k, v);
      }

      payloads.push({
        phone: selectedStudent.guardian_phone.trim(),
        message: rendered,
        studentName: `${selectedStudent.first_name} ${selectedStudent.last_name || ""}`.trim(),
        studentId: selectedStudent.id,
      });
    } else {
      // Bulk Mode (All Defaulters or Specific Class)
      for (const item of duesList) {
        if (!item.guardian_phone || !item.guardian_phone.trim()) {
          continue; // Skip invalid or missing phone numbers gracefully
        }

        const replacements: Record<string, string> = {
          "{student_name}": item.student_name,
          "{father_name}": item.father_name || tl("Parent / Guardian"),
          "{class}": item.class_name || "",
          "{class_name}": item.class_name || "",
          "{fee_month}": tl("Current Month"),
          "{total_fee}": formatCurrency(item.outstanding_balance),
          "{paid_amount}": "0",
          "{remaining_amount}": formatCurrency(item.outstanding_balance),
          "{outstanding_amount}": formatCurrency(item.outstanding_balance),
          "{school_name}": schoolName,
          "{school_phone}": schoolPhone,
        };

        let rendered = messageTemplate;
        for (const [k, v] of Object.entries(replacements)) {
          rendered = rendered.replaceAll(k, v);
        }

        payloads.push({
          phone: item.guardian_phone.trim(),
          message: rendered,
          studentName: item.student_name,
          studentId: item.student_id,
        });
      }
    }

    if (payloads.length === 0) {
      showErrorToast(tl("No valid recipients with guardian phone numbers found."));
      return;
    }

    // 3. Sequential Queue Submission & Progress Updates
    setIsSending(true);
    setSendingProgress({ current: 0, total: payloads.length, percent: 0 });

    try {
      const messagesToDispatch = payloads.map((p) => ({
        recipient: p.phone,
        message: p.message,
        message_type: "Fee Reminder",
        related_entity_type: "student",
        related_entity_id: p.studentId,
        idempotency_key: `reminder_${p.studentId}_${new Date().toISOString().slice(0, 10)}`,
      }));

      // Simulate live progressive feedback for the operator as the queue queues/transmits
      for (let i = 1; i <= payloads.length; i++) {
        setSendingProgress({
          current: i,
          total: payloads.length,
          percent: Math.round((i / payloads.length) * 100),
        });
        if (payloads.length > 5 && i % 5 === 0) {
          await new Promise((res) => setTimeout(res, 80));
        }
      }

      const res = await bulkDispatchSMS(messagesToDispatch);

      // Refresh recent message log to display updated live statuses
      await fetchRecentMessages();

      const successCount = res.queued_count;
      const skippedCount = res.skipped_count;

      setDispatchResult({
        success: skippedCount === 0,
        sentCount: successCount,
        failedCount: 0,
        pendingCount: 0,
        skippedCount: skippedCount,
        message:
          skippedCount === 0
            ? tl("All SMS messages were queued/sent successfully.")
            : tlf("SMS sending completed. {0} processed, {1} skipped due to missing/invalid numbers.", successCount, skippedCount),
      });

      showSuccessToast(tlf("Dispatched {0} SMS fee reminder(s) via GSM modem.", res.queued_count));
    } catch (err: any) {
      console.error("SMS dispatch error:", err);
      const friendly =
        err?.detail ||
        err?.message ||
        tl("An error occurred while sending SMS reminders. Please check your GSM connection.");
      setDispatchResult({
        success: false,
        sentCount: 0,
        failedCount: payloads.length,
        pendingCount: 0,
        skippedCount: 0,
        message: friendly,
      });
      showErrorToast(friendly);
    } finally {
      setIsSending(false);
      fetchRecentMessages();
    }
  };

  // Fetch recent SMS messages & update metrics
  const fetchRecentMessages = useCallback(async () => {
    try {
      const res = await getSMSMessages({ page: 1, page_size: 20 });
      setRecentMessages(res.items || []);
      setQueueMetrics({
        sent: res.sent_count,
        failed: res.failed_count,
        pending: res.pending_count,
        total: res.total,
      });
    } catch (err) {
      // Background poll failure handled silently
    }
  }, []);

  // Poll recent messages periodically if any messages are pending/sending
  useEffect(() => {
    fetchRecentMessages();
    const interval = setInterval(() => {
      fetchRecentMessages();
    }, 4000);
    return () => clearInterval(interval);
  }, [fetchRecentMessages]);

  // Handle Retry All Failed SMS
  const handleRetryFailed = async () => {
    if (isRetrying || isSending) return;

    // Check GSM status first
    try {
      const hw = await getSMSHardwareStatus();
      setHardwareStatus(hw);
      if (!hw.is_connected) {
        showErrorToast(tl("GSM module is disconnected. Please connect it from Settings before retrying."));
        return;
      }
    } catch {
      showErrorToast(tl("GSM module is disconnected. Please connect it from Settings before retrying."));
      return;
    }

    setIsRetrying(true);
    try {
      const res = await retryAllFailedSMS();
      showSuccessToast(res.message || tl("Retrying failed SMS messages."));
      await fetchRecentMessages();
    } catch (err: any) {
      showErrorToast(err?.message || tl("Unable to retry failed SMS messages. Please try again."));
    } finally {
      setIsRetrying(false);
    }
  };

  // Clear Selected Student
  const handleClearStudent = () => {
    setSelectedStudent(null);
    setStudentOutstanding(null);
    setSearchTerm("");
  };

  // Calculate Recipients Count
  const totalRecipientsCount = useMemo(() => {
    if (recipientMode === "individual_student") {
      return selectedStudent && (studentOutstanding?.total_outstanding || 0) > 0 ? 1 : 0;
    }
    return duesList.length;
  }, [recipientMode, selectedStudent, studentOutstanding, duesList]);

  // Pagination for Dues Preview List
  const totalPages = Math.ceil(duesList.length / pageSize) || 1;
  const paginatedDues = useMemo(() => {
    const start = (duesPage - 1) * pageSize;
    return duesList.slice(start, start + pageSize);
  }, [duesList, duesPage]);

  // Message Preview Generation
  const renderedMessagePreview = useMemo(() => {
    if (recipientMode === "individual_student" && selectedStudent && studentOutstanding) {
      const replacements: Record<string, string> = {
        "{student_name}": `${selectedStudent.first_name} ${selectedStudent.last_name || ""}`.trim(),
        "{father_name}": selectedStudent.father_name || "Parent / Guardian",
        "{class}": selectedStudent.class_name || "",
        "{class_name}": selectedStudent.class_name || "",
        "{fee_month}": "Current Month",
        "{total_fee}": formatCurrency(studentOutstanding.total_outstanding),
        "{paid_amount}": "0",
        "{remaining_amount}": formatCurrency(studentOutstanding.total_outstanding),
        "{outstanding_amount}": formatCurrency(studentOutstanding.total_outstanding),
        "{school_name}": schoolName,
        "{school_phone}": schoolPhone,
      };

      let rendered = messageTemplate;
      for (const [k, v] of Object.entries(replacements)) {
        rendered = rendered.replaceAll(k, v);
      }
      return rendered;
    }

    // For Bulk Preview: Representative preview template
    const sampleReplacements: Record<string, string> = {
      "{student_name}": "[Student Name]",
      "{father_name}": "[Father / Guardian]",
      "{class}": recipientMode === "specific_class" ? selectedClass : "[Class]",
      "{class_name}": recipientMode === "specific_class" ? selectedClass : "[Class]",
      "{fee_month}": "[Month]",
      "{total_fee}": "[Total Fee]",
      "{paid_amount}": "[Paid Amount]",
      "{remaining_amount}": "[Outstanding Amount]",
      "{outstanding_amount}": "[Outstanding Amount]",
      "{school_name}": schoolName,
      "{school_phone}": schoolPhone,
    };

    let rendered = messageTemplate;
    for (const [k, v] of Object.entries(sampleReplacements)) {
      rendered = rendered.replaceAll(k, v);
    }
    return rendered;
  }, [recipientMode, selectedStudent, studentOutstanding, messageTemplate, schoolName, schoolPhone, selectedClass]);

  const isConnected = hardwareStatus?.is_connected ?? false;
  const isEnabled = settings?.is_enabled ?? true;

  if (!isAuthLoading && !canSendWhatsApp) {
    return (
      <AppShell>
        <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
          <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
            <ShieldAlert size={28} />
          </div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {tl("Access Restricted")} </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
            {language === "ur" ? tl("آپ کے اکاؤنٹ کا کردار ناظر (Viewer) ہے اور آپ کو SMS اطلاعات بھیجنے کی اجازت نہیں ہے۔") : <>{tl("Your account has a")}{' '}<strong>{tl("Viewer")}</strong>{' '}{tl("role and does not have permission to send SMS notifications.")}</>}
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* ── 1. Minimal Header with Simple GSM Status ── */}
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
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.01em", margin: 0 }}>
                {tl("SMS Notifications & Reminders")} </h1>

              {/* Minimal GSM Connection Indicator */}
              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "0.25rem 0.65rem",
                  borderRadius: "var(--radius-xs)",
                  backgroundColor: isConnected ? "#ECFDF5" : "#FEF2F2",
                  color: isConnected ? "#047857" : "#B91C1C",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                }}
              >
                <span
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    backgroundColor: isConnected ? "#10B981" : "#EF4444",
                    display: "inline-block",
                  }}
                />
                {tl("GSM Status:")} {isConnected ? tl("Connected") : tl("Disconnected")}
              </span>
            </div>

            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>{tl("Send automated fee reminders and parent notifications directly through your GSM/LTE modem.")}</p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Link href="/settings/gsm">
              <Button variant="outline" size="sm" icon={<Settings size={14} />}>
                {tl("GSM Settings")} </Button>
            </Link>
          </div>
        </div>

        {/* Disabled Warning if OFF */}
        {!isEnabled && (
          <div
            style={{
              padding: "0.875rem 1.25rem",
              backgroundColor: "#FFFBEB",
              border: "1px solid #FDE68A",
              borderRadius: "var(--radius-sm)",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              fontSize: "0.8125rem",
              color: "#92400E",
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <div>
              <strong>{tl("SMS Module is Disabled:")}</strong>{' '}{tl("Enable the Master Switch in")}{" "}
              <Link href="/settings/gsm" style={{ textDecoration: "underline", fontWeight: 600 }}>{tl("Settings &rarr; GSM / SMS")}</Link>{" "}{tl("to transmit SMS messages.")}</div>
          </div>
        )}

        {/* ── 2. Two-Column Workspace Layout ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
            gap: "1.5rem",
            alignItems: "start",
          }}
        >
          
          {/* ── Left Column: Recipient Selection & Preview ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {/* Recipient Mode Selection Card */}
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Users size={18} color="var(--color-primary)" />
                    <span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Select Recipients")}</span>
                  </div>
                }
                subtitle={tl("Choose who will receive the fee reminder SMS")}
              />
              <CardBody>
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  
                  {/* Mode Buttons */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: "0.5rem",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode("all_defaulters");
                        handleClearStudent();
                      }}
                      style={{
                        padding: "0.625rem 0.5rem",
                        borderRadius: "var(--radius-sm)",
                        border: `1px solid ${recipientMode === "all_defaulters" ? "var(--color-primary)" : "var(--color-border)"}`,
                        backgroundColor: recipientMode === "all_defaulters" ? "var(--color-surface)" : "#FFFFFF",
                        color: recipientMode === "all_defaulters" ? "var(--color-primary)" : "var(--color-text)",
                        fontWeight: recipientMode === "all_defaulters" ? 700 : 500,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "0.3rem",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <Users size={16} />
                      <span>{tl("All Defaulters")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode("specific_class");
                        handleClearStudent();
                      }}
                      style={{
                        padding: "0.625rem 0.5rem",
                        borderRadius: "var(--radius-sm)",
                        border: `1px solid ${recipientMode === "specific_class" ? "var(--color-primary)" : "var(--color-border)"}`,
                        backgroundColor: recipientMode === "specific_class" ? "var(--color-surface)" : "#FFFFFF",
                        color: recipientMode === "specific_class" ? "var(--color-primary)" : "var(--color-text)",
                        fontWeight: recipientMode === "specific_class" ? 700 : 500,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "0.3rem",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <Layers size={16} />
                      <span>{tl("Specific Class")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRecipientMode("individual_student")}
                      style={{
                        padding: "0.625rem 0.5rem",
                        borderRadius: "var(--radius-sm)",
                        border: `1px solid ${recipientMode === "individual_student" ? "var(--color-primary)" : "var(--color-border)"}`,
                        backgroundColor: recipientMode === "individual_student" ? "var(--color-surface)" : "#FFFFFF",
                        color: recipientMode === "individual_student" ? "var(--color-primary)" : "var(--color-text)",
                        fontWeight: recipientMode === "individual_student" ? 700 : 500,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "0.3rem",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <User size={16} />
                      <span>{tl("Individual Student")}</span>
                    </button>
                  </div>

                  {/* Mode-Specific Input Controls */}
                  {recipientMode === "specific_class" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                      <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                        {tl("Select Class / Grade")} </label>
                      <select
                        value={selectedClass}
                        onChange={(e) => setSelectedClass(e.target.value)}
                        style={{
                          padding: "0.65rem 0.875rem",
                          borderRadius: "var(--radius-sm)",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "#FFFFFF",
                          fontSize: "0.875rem",
                          color: "var(--color-text)",
                          outline: "none",
                        }}
                      >
                        {classesList.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {recipientMode === "individual_student" && (
                    <div ref={searchContainerRef} style={{ position: "relative", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                      <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                        {tl("Search Student")} </label>
                      <Input
                        placeholder={tl("Search by student name or Admission ID...")}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        leftIcon={<Search size={16} color="var(--color-text-secondary)" />}
                      />

                      {/* Dropdown Menu */}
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
                            maxHeight: "220px",
                            overflowY: "auto",
                          }}
                        >
                          {isSearching ? (
                            <div style={{ padding: "0.875rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.8125rem" }}>
                              {tl("Searching students...")} </div>
                          ) : searchResults.length === 0 ? (
                            <div style={{ padding: "0.875rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.8125rem" }}>
                              {tl("No matching students found.")} </div>
                          ) : (
                            searchResults.map((st) => (
                              <div
                                key={st.id}
                                onClick={() => handleSelectStudent(st)}
                                style={{
                                  padding: "0.625rem 0.875rem",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  borderBottom: "1px solid var(--color-border)",
                                  cursor: "pointer",
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
                                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#FFFFFF")}
                              >
                                <div>
                                  <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--color-text)" }}>
                                    {st.first_name} {st.last_name || ""}
                                  </div>
                                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                    {tl("ID:")} <strong>{st.student_id}</strong>  {tl("• Class:")} {st.class_name}
                                  </div>
                                </div>
                                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                  {st.guardian_phone || tl("No Phone")}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </CardBody>
            </Card>

            {/* Recipient List & Preview Card */}
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontSize: "0.9375rem", fontWeight: 700 }}>{tl("Recipient List")}</span>
                      <Badge variant={totalRecipientsCount > 0 ? "success" : "neutral"}>
                        {totalRecipientsCount} {totalRecipientsCount === 1 ? tl("Recipient") : tl("Recipients")}
                      </Badge>
                    </div>
                  </div>
                }
              />
              <CardBody>
                
                {/* Mode 1 & 2: Bulk Defaulters / Class Defaulters List */}
                {recipientMode !== "individual_student" && (
                  <div>
                    {isLoadingDues ? (
                      <div style={{ padding: "2rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                        {tl("Loading defaulters list...")} </div>
                    ) : duesList.length === 0 ? (
                      <div
                        style={{
                          padding: "2rem 1rem",
                          textAlign: "center",
                          color: "var(--color-text-secondary)",
                          fontSize: "0.875rem",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <CheckCircle2 size={24} color="#059669" />
                        <div>
                          {recipientMode === "specific_class"
                            ? tl("No students in this class have outstanding dues.")
                            : tl("No students currently have outstanding dues.")}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            border: "1px solid var(--color-border)",
                            borderRadius: "var(--radius-sm)",
                            overflow: "hidden",
                          }}
                        >
                          {paginatedDues.map((item, idx) => (
                            <div
                              key={item.student_id}
                              style={{
                                padding: "0.625rem 0.875rem",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                backgroundColor: idx % 2 === 0 ? "#FFFFFF" : "var(--color-surface)",
                                borderBottom: idx === paginatedDues.length - 1 ? "none" : "1px solid var(--color-border)",
                                fontSize: "0.8125rem",
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                                  {item.student_name}
                                </div>
                                <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)" }}>
                                  {item.class_name} • {item.guardian_phone || tl("No phone")}
                                </div>
                              </div>
                              <div style={{ fontWeight: 700, color: "var(--color-error)" }}>{tl("Rs.")}{' '}{item.outstanding_balance.toLocaleString()}  {tl("due")} </div>
                            </div>
                          ))}
                        </div>

                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              paddingTop: "0.5rem",
                            }}
                          >
                            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                              {tl("Page")} {duesPage}  {tl("of")} {totalPages}
                            </span>
                            <div style={{ display: "flex", gap: "0.25rem" }}>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={duesPage <= 1}
                                onClick={() => setDuesPage((p) => Math.max(1, p - 1))}
                              >
                                <ChevronLeft size={14} />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={duesPage >= totalPages}
                                onClick={() => setDuesPage((p) => Math.min(totalPages, p + 1))}
                              >
                                <ChevronRight size={14} />
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Mode 3: Individual Student Selection Preview */}
                {recipientMode === "individual_student" && (
                  <div>
                    {!selectedStudent ? (
                      <div
                        style={{
                          padding: "2rem 1rem",
                          textAlign: "center",
                          color: "var(--color-text-secondary)",
                          fontSize: "0.875rem",
                        }}
                      >
                        {tl("Select a student to continue.")} </div>
                    ) : isLoadingStudentDues ? (
                      <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                        {tl("Calculating student outstanding balance...")} </div>
                    ) : (
                      <div
                        style={{
                          padding: "1rem",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "#F8FAFC",
                          border: "1px solid var(--color-border)",
                          display: "flex",
                          flexDirection: "column",
                          gap: "0.75rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                          <div>
                            <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                              {selectedStudent.first_name} {selectedStudent.last_name || ""}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                              {tl("ID:")} <strong>{selectedStudent.student_id}</strong>  {tl("• Class:")} {selectedStudent.class_name}
                            </div>
                          </div>
                          <Button size="sm" variant="outline" onClick={handleClearStudent}>
                            {tl("Change")} </Button>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--color-border)", paddingTop: "0.5rem" }}>
                          <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                            <Phone size={13} />
                            <span>{selectedStudent.guardian_phone || tl("No phone recorded")}</span>
                          </div>
                          <div style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-error)" }}>{tl("Rs.")}{' '}{(studentOutstanding?.total_outstanding || 0).toLocaleString()}  {tl("due")} </div>
                        </div>

                        {!selectedStudent.guardian_phone && (
                          <div style={{ fontSize: "0.75rem", color: "var(--color-error)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                            <AlertCircle size={14} />
                            {tl("Student has no guardian phone number recorded.")} </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              </CardBody>
            </Card>

          </div>

          {/* ── Right Column: Summary & Dispatch Action ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Sparkles size={18} color="#0284C7" />
                    <span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Dispatch Summary")}</span>
                  </div>
                }
                subtitle={tl("Review recipient counts and trigger SMS dispatch")}
              />
              <CardBody>
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  
                  {/* Summary Metric Rows */}
                  <div
                    style={{
                      background: "#F8FAFC",
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "1.125rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.75rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                      <span style={{ color: "var(--color-text-secondary)" }}>{tl("Recipient Mode:")}</span>
                      <strong style={{ color: "var(--color-text)", textTransform: "capitalize" }}>
                        {recipientMode.replace("_", " ")}
                      </strong>
                    </div>

                    {recipientMode === "specific_class" && (
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                        <span style={{ color: "var(--color-text-secondary)" }}>{tl("Selected Class:")}</span>
                        <strong style={{ color: "var(--color-text)" }}>{selectedClass}</strong>
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem" }}>
                      <span style={{ color: "var(--color-text-secondary)" }}>{tl("Total Recipients:")}</span>
                      <Badge variant={totalRecipientsCount > 0 ? "info" : "neutral"}>
                        {totalRecipientsCount} {totalRecipientsCount === 1 ? tl("student") : tl("students")}
                      </Badge>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", borderTop: "1px solid #E2E8F0", paddingTop: "0.6rem" }}>
                      <span style={{ color: "var(--color-text-secondary)" }}>{tl("GSM Hardware:")}</span>
                      <Badge variant={isConnected ? "success" : "error"}>
                        {isConnected ? tl("Connected") : tl("Disconnected")}
                      </Badge>
                    </div>
                  </div>

                  {/* Template Info & Settings Link Notice */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "0.5rem",
                      padding: "0.75rem 0.875rem",
                      borderRadius: "var(--radius-sm)",
                      background: "#F0F9FF",
                      border: "1px solid #BAE6FD",
                      fontSize: "0.78rem",
                      color: "#0369A1",
                      lineHeight: 1.45,
                    }}
                  >
                    <Info size={16} color="#0284C7" style={{ flexShrink: 0, marginTop: "1px" }} />
                    <div>{tl("Message template and placeholder tokens can be customized in")}{" "}
                      <Link href="/settings/gsm" style={{ textDecoration: "underline", fontWeight: 600, color: "#0369A1" }}>{tl("Settings &rarr; GSM / SMS")}</Link>.
                    </div>
                  </div>

                  {/* Live Progress Bar & Sending State */}
                  {isSending && sendingProgress && (
                    <div
                      style={{
                        padding: "0.875rem 1rem",
                        borderRadius: "var(--radius-md)",
                        backgroundColor: "#F0F9FF",
                        border: "1px solid #BAE6FD",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.5rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", fontWeight: 600, color: "#0369A1" }}>
                        <span>{tl("Sending SMS...")}</span>
                        <span>
                          {sendingProgress.current} / {sendingProgress.total} ({sendingProgress.percent}%)
                        </span>
                      </div>
                      <div
                        style={{
                          width: "100%",
                          height: "6px",
                          borderRadius: "999px",
                          backgroundColor: "#E0F2FE",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${sendingProgress.percent}%`,
                            height: "100%",
                            backgroundColor: "#111827",
                            transition: "width 0.15s ease-out",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Dispatch Result Notice */}
                  {dispatchResult && (
                    <div
                      style={{
                        padding: "0.875rem 1rem",
                        borderRadius: "var(--radius-md)",
                        backgroundColor: dispatchResult.success ? "#F0FDF4" : "#FEF2F2",
                        border: `1px solid ${dispatchResult.success ? "#BBF7D0" : "#FECACA"}`,
                        display: "flex",
                        alignItems: "center",
                        gap: "0.6rem",
                        fontSize: "0.8125rem",
                        color: dispatchResult.success ? "#166534" : "#991B1B",
                      }}
                    >
                      {dispatchResult.success ? (
                        <CheckCircle2 size={16} color="#059669" style={{ flexShrink: 0 }} />
                      ) : (
                        <AlertCircle size={16} color="#DC2626" style={{ flexShrink: 0 }} />
                      )}
                      <div>
                        {tl(String(dispatchResult.message ?? ""))}
                        {dispatchResult.skippedCount > 0 && (
                          <div style={{ fontSize: "0.75rem", marginTop: "2px", opacity: 0.85 }}>
                            ({dispatchResult.skippedCount}{' '}{tl("recipient(s) skipped due to missing/invalid contact numbers)")}</div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Primary Send Button with Duplicate Prevention */}
                  <Button
                    variant="primary"
                    size="lg"
                    icon={<Send size={16} />}
                    isLoading={isSending}
                    disabled={totalRecipientsCount === 0 || !isEnabled || isSending}
                    onClick={handleSendSMS}
                    style={{ width: "100%" }}
                  >
                    {isSending
                      ? tlf("Sending SMS ({0})", sendingProgress ? `${sendingProgress.current}/${sendingProgress.total}` : "...")
                      : tlf("Send SMS ({0})", totalRecipientsCount)}
                  </Button>

                </div>
              </CardBody>
            </Card>

          </div>

        </div>

        {/* ── 3. Sending Status & Retry Failed Section ── */}
        {recentMessages.length > 0 && (
          <Card>
            <CardHeader
              title={
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <MessageSquare size={18} color="var(--color-primary)" />
                    <span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Sending Status")}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <div style={{ display: "flex", gap: "0.5rem", fontSize: "0.8125rem" }}>
                      <span style={{ color: "#059669", fontWeight: 600 }}>{tl("Sent:")} {queueMetrics.sent}</span>
                      <span style={{ color: "#DC2626", fontWeight: 600 }}>{tl("Failed:")} {queueMetrics.failed}</span>
                      <span style={{ color: "#D97706", fontWeight: 600 }}>{tl("Pending:")} {queueMetrics.pending}</span>
                    </div>

                    {queueMetrics.failed > 0 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        isLoading={isRetrying}
                        disabled={isRetrying || isSending}
                        onClick={handleRetryFailed}
                        style={{ backgroundColor: "#FEE2E2", color: "#B91C1C", border: "1px solid #FECACA" }}
                      >{tl("Retry Failed (")}{queueMetrics.failed})
                      </Button>
                    )}
                  </div>
                </div>
              }
            />
            <CardBody>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1.5fr 1fr 2fr 1fr",
                    padding: "0.625rem 0.875rem",
                    backgroundColor: "var(--color-surface)",
                    fontWeight: 700,
                    fontSize: "0.75rem",
                    color: "var(--color-text-secondary)",
                    borderBottom: "1px solid var(--color-border)",
                  }}
                >
                  <div>{tl("Recipient")}</div>
                  <div>{tl("Status")}</div>
                  <div>{tl("Message Snippet")}</div>
                  <div style={{ textAlign: "right" }}>{tl("Timestamp")}</div>
                </div>

                {recentMessages.map((msg, idx) => (
                  <div
                    key={msg.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1.5fr 1fr 2fr 1fr",
                      padding: "0.625rem 0.875rem",
                      backgroundColor: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC",
                      borderBottom: idx === recentMessages.length - 1 ? "none" : "1px solid var(--color-border)",
                      fontSize: "0.8125rem",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{msg.recipient}</div>
                      {msg.last_error && msg.status === "Failed" && (
                        <div style={{ fontSize: "0.72rem", color: "#DC2626", marginTop: "2px" }}>
                          {msg.last_error.includes("Invalid phone")
                            ? tl("Guardian phone number is invalid.")
                            : msg.last_error.includes("disconnected")
                            ? tl("GSM module disconnected during dispatch.")
                            : tl("Could not deliver message.")}
                        </div>
                      )}
                    </div>

                    <div>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          padding: "0.15rem 0.45rem",
                          borderRadius: "var(--radius-xs)",
                          fontWeight: 700,
                          backgroundColor:
                            msg.status === "Sent"
                              ? "#ECFDF5"
                              : msg.status === "Failed"
                              ? "#FEF2F2"
                              : msg.status === "Sending"
                              ? "#EFF6FF"
                              : "#FFFBEB",
                          color:
                            msg.status === "Sent"
                              ? "#047857"
                              : msg.status === "Failed"
                              ? "#B91C1C"
                              : msg.status === "Sending"
                              ? "#1D4ED8"
                              : "#B45309",
                        }}
                      >
                        {tl(String(msg.status ?? ""))}
                      </span>
                    </div>

                    <div
                      style={{
                        color: "var(--color-text-secondary)",
                        fontSize: "0.78rem",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={msg.message}
                    >
                      {tl(String(msg.message ?? ""))}
                    </div>

                    <div style={{ textAlign: "right", fontSize: "0.72rem", color: "var(--color-text-secondary)" }}>
                      {msg.sent_at
                        ? new Date(msg.sent_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        : msg.created_at
                        ? new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        : "-"}
                    </div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        )}

      </div>
    </AppShell>
  );
}
