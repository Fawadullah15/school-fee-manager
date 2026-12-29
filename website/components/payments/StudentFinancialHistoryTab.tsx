"use client";

import React, { useState, useEffect } from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/LoadingState";
import { StudentFinancialHistoryModal } from "./StudentFinancialHistoryModal";
import { getStudents } from "@/lib/api";
import { Student } from "@/types/student";
import {
  Search,
  History,
  User,
  GraduationCap,
  Phone,
  X,
  FileSpreadsheet,
  AlertCircle,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export const StudentFinancialHistoryTab: React.FC = () => {
  const { tl } = useLanguage();
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [students, setStudents] = useState<Student[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Selected Student for Modal
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) {
      setStudents([]);
      setHasSearched(false);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        setSearchError(null);
        const res = await getStudents({
          search: searchQuery.trim(),
          page_size: 25,
        });
        setStudents(res.items || []);
        setHasSearched(true);
      } catch (err: any) {
        console.error(tl("Failed to search students:"), err);
        setSearchError(tl("Something went wrong while searching. Please try again."));
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleOpenHistory = (studentId: number) => {
    setSelectedStudentId(studentId);
    setIsModalOpen(true);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setStudents([]);
    setHasSearched(false);
    setSearchError(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* ── Search Bar Card ── */}
      <Card>
        <CardBody>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <History size={18} color="var(--color-primary)" />
              <span style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                {tl("Search Student")} </span>
            </div>

            <div style={{ position: "relative", width: "100%" }}>
              <div
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--color-text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  pointerEvents: "none",
                }}
              >
                <Search size={16} />
              </div>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tl("Search student by name, ID, or roll number...")}
                style={{
                  width: "100%",
                  padding: "0.65rem 2.25rem 0.65rem 2.25rem",
                  fontSize: "0.875rem",
                  color: "var(--color-text)",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "border-color 0.15s ease",
                }}
                onFocus={(e) => (e.target.style.borderColor = "var(--color-primary)")}
                onBlur={(e) => (e.target.style.borderColor = "var(--color-border)")}
                autoFocus
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  style={{
                    position: "absolute",
                    right: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--color-text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    padding: "4px",
                  }}
                  title={tl("Clear search")}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      {/* ── Search States ── */}
      {isSearching ? (
        <Card>
          <CardBody>
            <div style={{ padding: "2.5rem 0" }}>
              <LoadingState message={tl("Searching students...")} />
            </div>
          </CardBody>
        </Card>
      ) : searchError ? (
        <Card>
          <CardBody>
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
                color: "var(--color-error)",
              }}
            >
              <AlertCircle size={28} />
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                {searchError}
              </div>
              <Button variant="secondary" size="sm" onClick={handleClearSearch}>
                {tl("Try Again")} </Button>
            </div>
          </CardBody>
        </Card>
      ) : hasSearched && students.length > 0 ? (
        /* ── Row-by-Row Search Results Table ── */
        <Card>
          <CardHeader
            title={
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                <span style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {tl("Search Results")} </span>
                <Badge variant="info">
                  {students.length} {students.length === 1 ? tl("student found") : tl("students found")}
                </Badge>
              </div>
            }
          />
          <div style={{ width: "100%", overflowX: "auto" }}>
            <Table>
              <Thead>
                <Tr>
                  <Th style={{ width: "120px" }}>{tl("Student ID")}</Th>
                  <Th>{tl("Student Name")}</Th>
                  <Th>{tl("Father / Guardian")}</Th>
                  <Th>{tl("Class & Section")}</Th>
                  <Th style={{ textAlign: "center", width: "100px" }}>{tl("Status")}</Th>
                  <Th style={{ textAlign: "right", width: "190px" }}>{tl("Action")}</Th>
                </Tr>
              </Thead>
              <Tbody>
                {students.map((st) => (
                  <Tr key={st.id}>
                    {/* Student ID */}
                    <Td>
                      <code
                        style={{
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          color: "var(--color-primary)",
                          backgroundColor: "var(--color-secondary)",
                          padding: "0.2rem 0.45rem",
                          borderRadius: "var(--radius-xs)",
                        }}
                      >
                        {st.student_id}
                      </code>
                    </Td>

                    {/* Student Name */}
                    <Td>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                        <div
                          style={{
                            width: "30px",
                            height: "30px",
                            borderRadius: "var(--radius-full)",
                            backgroundColor: "var(--color-secondary)",
                            color: "var(--color-primary)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {`${st.first_name?.[0] || ""}${st.last_name?.[0] || ""}`.toUpperCase()}
                        </div>
                        <div style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.875rem" }}>
                          {st.full_name}
                        </div>
                      </div>
                    </Td>

                    {/* Father Name */}
                    <Td style={{ color: "var(--color-text-secondary)", fontSize: "0.8125rem" }}>
                      {st.father_name || "—"}
                    </Td>

                    {/* Class & Section */}
                    <Td>
                      <span style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.8125rem" }}>
                        {st.class_name}
                      </span>
                      {st.section && st.section !== "—" && (
                        <span style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem", marginLeft: "0.35rem" }}>{tl("(Sec")}{' '}{st.section})
                        </span>
                      )}
                    </Td>

                    {/* Status */}
                    <Td style={{ textAlign: "center" }}>
                      <Badge variant={st.status === "Active" ? "success" : "neutral"}>
                        {st.status}
                      </Badge>
                    </Td>

                    {/* Action Button */}
                    <Td style={{ textAlign: "right" }}>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<History size={13} />}
                        onClick={() => handleOpenHistory(st.id)}
                        style={{ fontWeight: 600, padding: "0.35rem 0.75rem" }}
                      >
                        {tl("Show Financial History")} </Button>
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </div>
        </Card>
      ) : hasSearched && students.length === 0 ? (
        <Card>
          <CardBody>
            <div
              style={{
                padding: "3rem 1rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-bg-subtle)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--color-text-secondary)",
                }}
              >
                <Search size={22} />
              </div>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--color-text)" }}>
                {tl("No students found.")} </div>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "380px", margin: 0 }}>
                {tl("Try another name, student ID, or roll number.")} </p>
              <Button variant="secondary" size="sm" onClick={handleClearSearch}>
                {tl("Clear Search")} </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        /* ── Empty State ── */
        <Card>
          <CardBody>
            <div
              style={{
                padding: "3.5rem 1.5rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.85rem",
              }}
            >
              <div
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "#E0F2FE",
                  color: "#0284C7",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FileSpreadsheet size={26} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "var(--color-text)" }}>
                  {tl("Search for a student to view their financial history.")} </div>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "440px", marginTop: "4px", margin: 0 }}>
                  {tl("Search by student name, admission number, or roll number to view their full billing history, fee vouchers, concessions, penalties, and statements.")} </p>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* ── Financial History Modal ── */}
      <StudentFinancialHistoryModal
        studentId={selectedStudentId}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedStudentId(null);
        }}
      />
    </div>
  );
};
