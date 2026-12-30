"use client";

import React, { useState } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { FeeGenerationPreviewRequest } from "@/types/monthly_fee";
import { Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface GenerationFormProps {
  availableClasses: string[];
  onGenerate: (request: FeeGenerationPreviewRequest) => Promise<void>;
  isLoading?: boolean;
}

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const YEARS = [
  { value: "2024", label: "2024" },
  { value: "2025", label: "2025" },
  { value: "2026", label: "2026" },
  { value: "2027", label: "2027" },
  { value: "2028", label: "2028" },
];

export const GenerationForm: React.FC<GenerationFormProps> = ({
  availableClasses,
  onGenerate,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState<string>("2026");
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1));
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [dueDate, setDueDate] = useState<string>(() => {
    // 10th of this month, or a week ahead if that is already past.
    const tenth = new Date(currentDate.getFullYear(),
      currentDate.getMonth(), 10);
    const due = tenth > currentDate
      ? tenth
      : new Date(currentDate.getTime() + 7 * 24 * 60 * 60 * 1000);
    return due.toISOString().slice(0, 10);
  });

  const handleMonthChange = (month: string) => {
    setSelectedMonth(month);
    setDueDate(`${selectedYear}-${month.padStart(2, "0")}-10`);
  };

  const handleYearChange = (year: string) => {
    setSelectedYear(year);
    setDueDate(`${year}-${selectedMonth.padStart(2, "0")}-10`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onGenerate({
      billing_year: Number(selectedYear),
      billing_month: Number(selectedMonth),
      class_name: selectedClass,
      due_date: dueDate,
    });
  };

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Sparkles size={18} color="var(--color-primary)" />
            <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
              {tl("Generate Fee")} </span>
          </div>
        }
        subtitle={tl("Select a billing period and target grade to generate student fee vouchers.")}
      />

      <CardBody>
        <form onSubmit={handleSubmit}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "1rem",
              alignItems: "end",
            }}
          >
            {/* Month */}
            <Select
              label={tl("Billing Month")}
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              options={MONTHS}
            />

            {/* Year */}
            <Select
              label={tl("Billing Year")}
              value={selectedYear}
              onChange={(e) => handleYearChange(e.target.value)}
              options={YEARS}
            />

            {/* Target Class */}
            <Select
              label={tl("Target Class")}
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              options={[
                { value: "All", label: tl("All Classes") },
                ...availableClasses.map((c) => ({ value: c, label: c })),
              ]}
            />

            {/* Due Date */}
            <Input
              label={tl("Voucher Due Date")}
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />

            {/* Submit / Generate */}
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
              <Button
                type="submit"
                variant="primary"
                size="md"
                icon={<Sparkles size={16} />}
                isLoading={isLoading}
                style={{ width: "100%", height: "38px" }}
              >
                {isLoading ? tl("Generating...") : tl("Generate Fee")}
              </Button>
            </div>
          </div>
        </form>
      </CardBody>
    </Card>
  );
};
