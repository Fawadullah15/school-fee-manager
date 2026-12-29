import type { Metadata } from "next";
import LandingClient from "./LandingClient";

/**
 * Public landing page for School Fee Manager.
 *
 * Server shell only (metadata + static export); the bilingual
 * English/Urdu content and toggle live in LandingClient.tsx.
 * Styling uses the school theme tokens from app/globals.css, so
 * landing follows school branding like every other shell.
 */

export const metadata: Metadata = {
  title: "School Fee Manager — Simple Fee Collection for Schools",
  description:
    "Monthly fee generation, counter collection (Cash, Bank, Easypaisa), receipts and vouchers with QR, dues tracking, expenses and reports — in English and Urdu.",
};

export const dynamic = "force-static";

export default function LandingPage() {
  return <LandingClient />;
}
