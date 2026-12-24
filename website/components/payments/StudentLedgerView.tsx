"use client";

import React, { useState, useEffect, useRef } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { getStudents, getStudentLedger } from "@/lib/api";
import { Student } from "@/types/student";
import { StudentLedger } from "@/types/payment";
import {
  Search,
  BookOpen,
  DollarSign,
  CreditCard,
  Receipt,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";

export const StudentLedgerView: React.FC = () => {
  // Search State
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Selected Student & Ledger State
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [ledgerData, setLedgerData] = useState<StudentLedger | null>(null);
  const [isLoadingLedger, setIsLoadingLedger] = useState<boolean>(false);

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

  // Debounced search for students
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await getStudents({ search: searchTerm.trim(), page_size: 5 });
        setSearchResults(res.items);
        setShowDropdown(true);
      } catch (err) {
        console.error("Student search error:", err);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const handleSelectStudent = async (student: Student) => {
    setSelectedStudent(student);
    setSearchTerm(`${student.first_name} ${student.last_name} (${student.student_id})`);
    setShowDropdown(false);

    try {
      setIsLoadingLedger(true);
      const data = await getStudentLedger(student.id);
      setLedgerData(data);
    } catch (err) {
      console.error("Failed to load student ledger:", err);
    } finally {
      setIsLoadingLedger(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      
      {/* Student Search Card */}
      <Card>
        <CardBody>
          <div ref={searchContainerRef} style={{ position: "relative" }}>
            <Input
              label="Select Student for Statement of Account"
              placeholder="Search by student name, roll number, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              leftIcon={<Search size={16} />}
              autoComplete="off"
            />

            {showDropdown && searchResults.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  right: 0,
                  zIndex: 50,
                  backgroundColor: "#FFFFFF",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  boxShadow: "var(--shadow-md)",
                  marginTop: "4px",
                  maxHeight: "200px",
                  overflowY: "auto",
                }}
              >
                {searchResults.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => handleSelectStudent(s)}
                    style={{
                      padding: "0.6rem 0.875rem",
                      cursor: "pointer",
                      borderBottom: "1px solid var(--color-border)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "0.85rem",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <div>
                      <strong style={{ color: "var(--color-text)" }}>
                        {s.first_name} {s.last_name}
                      </strong>
                      <span style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem", marginLeft: "6px" }}>
                        ({s.student_id})
                      </span>
                      <div style={{ fontSize: "0.725rem", color: "var(--color-text-muted)" }}>
                        Class: {s.class_name} • Father: {s.father_name}
                      </div>
                    </div>
                    <Badge variant="neutral">{s.class_name}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Ledger Content Area */}
      {selectedStudent && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* Summary Metric Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
            
            {/* Total Billed */}
            <div
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.25rem",
                boxShadow: "var(--shadow-xs)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-text-secondary)", fontSize: "0.775rem", fontWeight: 600 }}>
                <ArrowUpRight size={15} color="var(--color-primary)" />
                <span>Total Billed (Debits)</span>
              </div>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.35rem" }}>
                {isLoadingLedger ? "..." : ledgerData?.formatted_total_billed || "Rs. 0"}
              </div>
            </div>

            {/* Total Paid */}
            <div
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.25rem",
                boxShadow: "var(--shadow-xs)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-text-secondary)", fontSize: "0.775rem", fontWeight: 600 }}>
                <ArrowDownLeft size={15} color="var(--color-success)" />
                <span>Total Paid (Credits)</span>
              </div>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--color-success)", marginTop: "0.35rem" }}>
                {isLoadingLedger ? "..." : ledgerData?.formatted_total_paid || "Rs. 0"}
              </div>
            </div>

            {/* Current Balance */}
            <div
              style={{
                backgroundColor: "var(--color-secondary)",
                border: "1px solid var(--color-primary)",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.25rem",
                boxShadow: "var(--shadow-xs)",
              }}
            >
              <div style={{ fontSize: "0.775rem", fontWeight: 700, color: "var(--color-primary)" }}>
                Current Outstanding Balance
              </div>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: (ledgerData?.current_balance || 0) > 0 ? "var(--color-error)" : "var(--color-primary)", marginTop: "0.35rem" }}>
                {isLoadingLedger ? "..." : ledgerData?.formatted_current_balance || "Rs. 0"}
              </div>
            </div>

          </div>

          {/* Statement of Account Table */}
          <Card>
            <CardHeader
              title={
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <BookOpen size={18} color="var(--color-primary)" />
                  <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
                    Statement of Account: {selectedStudent.first_name} {selectedStudent.last_name}
                  </span>
                </div>
              }
              subtitle={`Student ID: ${selectedStudent.student_id} • Class: ${selectedStudent.class_name} • Father: ${selectedStudent.father_name}`}
            />

            <CardBody>
              {isLoadingLedger ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <Skeleton height="36px" />
                  <Skeleton height="40px" />
                  <Skeleton height="40px" />
                </div>
              ) : !ledgerData || ledgerData.entries.length === 0 ? (
                <div style={{ padding: "2rem 1rem" }}>
                  <EmptyState
                    icon={<Receipt size={24} />}
                    title="No financial transactions recorded"
                    description="Fee vouchers and payments for this student will appear in this ledger."
                  />
                </div>
              ) : (
                <div style={{ width: "100%", overflowX: "auto" }}>
                  <Table>
                    <Thead>
                      <Tr>
                        <Th>Date</Th>
                        <Th>Description</Th>
                        <Th>Reference</Th>
                        <Th style={{ textAlign: "right" }}>Debit (Charge)</Th>
                        <Th style={{ textAlign: "right" }}>Credit (Payment)</Th>
                        <Th style={{ textAlign: "right" }}>Running Balance</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {ledgerData.entries.map((entry, idx) => (
                        <Tr
                          key={idx}
                          style={{
                            backgroundColor: entry.is_reversed ? "#FEF2F2" : undefined,
                          }}
                        >
                          <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                            {entry.date}
                          </Td>

                          <Td>
                            <span style={{ fontSize: "0.85rem", color: "var(--color-text)", fontWeight: 500 }}>
                              {entry.description}
                            </span>
                          </Td>

                          <Td style={{ fontSize: "0.775rem", color: "var(--color-text-secondary)" }}>
                            <code>{entry.reference}</code>
                          </Td>

                          <Td style={{ textAlign: "right", fontSize: "0.825rem", color: "var(--color-text)" }}>
                            {entry.formatted_debit}
                          </Td>

                          <Td style={{ textAlign: "right", fontSize: "0.825rem", color: entry.credit ? "var(--color-success)" : "var(--color-text-secondary)", fontWeight: entry.credit ? 600 : 400 }}>
                            {entry.formatted_credit}
                          </Td>

                          <Td style={{ textAlign: "right" }}>
                            <strong style={{ fontSize: "0.875rem", color: entry.running_balance > 0 ? "var(--color-error)" : "var(--color-text)" }}>
                              {entry.formatted_balance}
                            </strong>
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </div>
              )}
            </CardBody>
          </Card>

        </div>
      )}

    </div>
  );
};
