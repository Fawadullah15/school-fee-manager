"use client";



import React from "react";

import { AppShell } from "@/components/layout/AppShell";

import { GlobalSearch } from "@/components/dashboard/GlobalSearch";

import { Zap } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";



export default function QuickActionsPage() {
  const { tl } = useLanguage();

  return (

    <AppShell>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

        

        {/* Page Header */}

        <div

          style={{

            display: "flex",

            flexDirection: "row",

            justifyContent: "space-between",

            alignItems: "center",

            flexWrap: "wrap",

            gap: "1rem",

          }}

        >

          <div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>

              <div

                style={{

                  width: "32px",

                  height: "32px",

                  borderRadius: "8px",

                  backgroundColor: "#EEF2FF",

                  display: "flex",

                  alignItems: "center",

                  justifyContent: "center",

                  color: "#4F46E5",

                }}

              >

                <Zap size={18} />

              </div>

              <h1

                style={{

                  fontSize: "1.5rem",

                  fontWeight: 700,

                  color: "var(--color-text)",

                  margin: 0,

                  letterSpacing: "-0.02em",

                }}

              >

                {tl("Quick Actions")} </h1>

            </div>

            <p

              style={{

                fontSize: "0.875rem",

                color: "var(--color-text-muted)",

                margin: "0.375rem 0 0 0",

              }}

            >{tl("Instantly find students, classes, fee vouchers, payments, and receipts with one-click actions.")}</p>

          </div>

        </div>



        {/* Global Search Component */}

        <GlobalSearch />



      </div>

    </AppShell>

  );

}


