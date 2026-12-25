import type { Metadata } from "next";
import type { CSSProperties } from "react";

/**
 * Public landing page for School Fee Manager.
 *
 * Static by design: no client hooks, no data fetching, no external images,
 * so it can be prerendered / statically exported with the rest of the site.
 * Styling follows the existing site conventions (inline styles + the
 * palette tokens from app/globals.css: primary var(--color-primary), navy var(--color-sidebar),
 * surface var(--color-surface-soft), border var(--color-border)). There is no Tailwind in this project.
 *
 * Honesty rules for this page:
 * - No prices, results, savings, or partnership claims.
 * - WhatsApp is a deep link the school taps to send manually — it is not
 *   automatic WhatsApp messaging.
 * - GSM SMS works only in the desktop app with a GSM device attached.
 * - Multi-school support is being added in Phase 3; it is not described
 *   here as already live.
 * - Demo / guide / video / contact links are placeholders (href="#")
 *   until real destinations exist.
 */

export const metadata: Metadata = {
  title: "School Fee Manager — Simple Fee Collection for Schools",
  description:
    "Monthly fee generation, counter collection (Cash, Bank, Easypaisa), receipts and vouchers with QR, dues tracking, expenses and reports — in English and Urdu.",
};

export const dynamic = "force-static";

const colors = {
  primary: "var(--color-primary)",
  primaryHover: "var(--color-primary-hover)",
  navy: "var(--color-sidebar)",
  surface: "var(--color-surface-soft)",
  card: "#FFFFFF",
  border: "var(--color-border)",
  text: "var(--color-sidebar)",
  textSecondary: "var(--color-text-secondary)",
  accent: "var(--color-accent)",
  success: "#16A34A",
};

const page: CSSProperties = {
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  color: colors.text,
  backgroundColor: colors.surface,
  lineHeight: 1.6,
};

const wrap: CSSProperties = {
  maxWidth: 1080,
  margin: "0 auto",
  padding: "0 1.25rem",
};

const section: CSSProperties = { padding: "3rem 0" };

const h2: CSSProperties = {
  fontSize: "1.6rem",
  letterSpacing: "-0.02em",
  margin: "0 0 0.5rem",
};

const lead: CSSProperties = {
  color: colors.textSecondary,
  maxWidth: 680,
  margin: "0 0 1.75rem",
};

const grid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
  gap: "1rem",
};

const card: CSSProperties = {
  backgroundColor: colors.card,
  border: `1px solid ${colors.border}`,
  borderRadius: 12,
  padding: "1.25rem",
  boxShadow: "0 1px 3px 0 rgba(15, 23, 42, 0.06)",
};

const cardTitle: CSSProperties = {
  fontSize: "1.02rem",
  margin: "0 0 0.4rem",
};

const cardText: CSSProperties = {
  color: colors.textSecondary,
  fontSize: "0.92rem",
  margin: 0,
};

const btnPrimary: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 48,
  padding: "0.7rem 1.4rem",
  backgroundColor: colors.primary,
  color: "#FFFFFF",
  borderRadius: 8,
  fontWeight: 600,
  textDecoration: "none",
};

const btnOutline: CSSProperties = {
  ...btnPrimary,
  backgroundColor: "#FFFFFF",
  color: colors.text,
  border: `1px solid ${colors.border}`,
};

const features: { title: string; text: string }[] = [
  {
    title: "Dashboard at a glance",
    text: "See collected, pending and overdue fees for the month on one screen, so the office knows where things stand.",
  },
  {
    title: "Students, classes & siblings",
    text: "Student records by class and section, with sibling links and concessions (discounts) applied where the school allows them.",
  },
  {
    title: "Fee heads & class structures",
    text: "Set up fee heads (for example tuition or transport) and a fee structure for each class, instead of typing amounts again every month.",
  },
  {
    title: "Monthly fee generation",
    text: "Generate the month's fees for a class or the whole school in one run, with a preview before anything is saved.",
  },
  {
    title: "Counter collection",
    text: "Collect fees at the counter by Cash, Bank or Easypaisa, and record part-payments against a student's dues.",
  },
  {
    title: "Receipts & vouchers with QR",
    text: "Print receipts and fee vouchers with a QR code, so a payment can be checked quickly later.",
  },
  {
    title: "WhatsApp reminder link",
    text: "Open a ready-made WhatsApp message for a parent and tap send yourself. It is a manual deep link, not automatic sending.",
  },
  {
    title: "Dues & ageing",
    text: "See who still owes, how old each due is, and class-wise dues summaries for follow-up.",
  },
  {
    title: "Expenses & reports",
    text: "Record school expenses and view collection and financial reports for the period you choose.",
  },
  {
    title: "English / Urdu (RTL)",
    text: "Switch the interface between English and Urdu with right-to-left layout, so staff can work in the language they prefer.",
  },
  {
    title: "Bulk import, backup & restore",
    text: "Import students in bulk instead of typing one by one, and keep backups you can restore if something goes wrong.",
  },
  {
    title: "Roles for your team",
    text: "Admin, Cashier and Viewer roles, so each person sees and does only what their job needs.",
  },
];

const steps: { title: string; text: string }[] = [
  {
    title: "1. Set up your school",
    text: "Add classes, fee heads and each class's fee structure once. Import your student list in bulk or add students one by one.",
  },
  {
    title: "2. Generate the month's fees",
    text: "Preview the month, then generate vouchers for a class or the whole school. Sibling concessions are applied as set up.",
  },
  {
    title: "3. Collect at the counter",
    text: "Take Cash, Bank or Easypaisa payments, print the receipt with QR, and send the parent a WhatsApp message if you wish.",
  },
  {
    title: "4. Follow up dues",
    text: "Check the dues and ageing lists, record expenses, and review reports at month end.",
  },
];

export default function LandingPage() {
  return (
    <main style={page}>
      {/* Header */}
      <header
        style={{
          backgroundColor: colors.navy,
          color: "var(--color-surface-soft)",
          padding: "1rem 0",
        }}
      >
        <div
          style={{
            ...wrap,
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <strong style={{ fontSize: "1.1rem" }}>School Fee Manager</strong>
          <nav
            aria-label="Landing"
            style={{ display: "flex", flexWrap: "wrap", gap: "1rem" }}
          >
            <a href="#features" style={{ color: "var(--color-border)" }}>
              Features
            </a>
            <a href="#how-it-works" style={{ color: "var(--color-border)" }}>
              How it works
            </a>
            <a href="#demo" style={{ color: "var(--color-border)" }}>
              Demo &amp; guide
            </a>
            <a href="#contact" style={{ color: "var(--color-border)" }}>
              Contact
            </a>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section style={{ ...section, paddingTop: "3.5rem" }}>
        <div style={wrap}>
          <p
            style={{
              color: colors.primary,
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              fontSize: "0.8rem",
              margin: "0 0 0.75rem",
            }}
          >
            For school offices in Pakistan
          </p>
          <h1
            style={{
              fontSize: "clamp(1.9rem, 5vw, 2.9rem)",
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
              margin: "0 0 1rem",
              maxWidth: 760,
            }}
          >
            Monthly fees, receipts and dues — in one simple place.
          </h1>
          <p style={{ ...lead, fontSize: "1.08rem" }}>
            School Fee Manager helps your office generate monthly fees, collect
            at the counter by Cash, Bank or Easypaisa, print receipts with QR
            codes, and follow up dues — in English or Urdu.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            {/* Placeholder: point to the real demo when it exists. */}
            <a href="#" style={btnPrimary} aria-label="Watch the demo (coming soon)">
              Watch the demo (coming soon)
            </a>
            <a href="#contact" style={btnOutline}>
              Talk to us
            </a>
          </div>
          <p style={{ color: colors.textSecondary, marginTop: "1rem" }}>
            Your school owns its data and can export it. Multi-school support
            is being added in Phase 3.
          </p>
        </div>
      </section>

      {/* Features */}
      <section id="features" style={{ ...section, backgroundColor: "#FFFFFF" }}>
        <div style={wrap}>
          <h2 style={h2}>What it does</h2>
          <p style={lead}>
            Built around the monthly fee cycle a school office already runs —
            no extra steps added for show.
          </p>
          <div style={grid}>
            {features.map((f) => (
              <article key={f.title} style={card}>
                <h3 style={cardTitle}>{f.title}</h3>
                <p style={cardText}>{f.text}</p>
              </article>
            ))}
          </div>
          <p style={{ color: colors.textSecondary, marginTop: "1.25rem" }}>
            Note: GSM SMS reminders work only in the desktop app with a GSM
            device attached to that computer. WhatsApp messages open ready to
            send and are sent by you, one tap at a time.
          </p>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" style={section}>
        <div style={wrap}>
          <h2 style={h2}>How it works</h2>
          <p style={lead}>Four steps, repeated every month.</p>
          <div style={grid}>
            {steps.map((s) => (
              <article key={s.title} style={card}>
                <h3 style={cardTitle}>{s.title}</h3>
                <p style={cardText}>{s.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Demo / guide / video placeholders */}
      <section id="demo" style={{ ...section, backgroundColor: "#FFFFFF" }}>
        <div style={wrap}>
          <h2 style={h2}>See it before you decide</h2>
          <p style={lead}>
            These links are placeholders for now and will be replaced with the
            real demo, guide and video.
          </p>
          <div style={grid}>
            <article style={card}>
              <h3 style={cardTitle}>Live demo</h3>
              <p style={cardText}>
                Try a sample school with demo data. Nothing you enter there is
                real school data.
              </p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="#" style={btnOutline}>
                  Open demo (coming soon)
                </a>
              </p>
            </article>
            <article style={card}>
              <h3 style={cardTitle}>User guide</h3>
              <p style={cardText}>
                A short, easy-words guide for office staff, in English with
                Urdu help where it matters.
              </p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="#" style={btnOutline}>
                  Read guide (coming soon)
                </a>
              </p>
            </article>
            <article style={card}>
              <h3 style={cardTitle}>Video walkthrough</h3>
              <p style={cardText}>
                A short video showing monthly generation, counter collection
                and a printed receipt.
              </p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="#" style={btnOutline}>
                  Watch video (coming soon)
                </a>
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Contact CTA placeholder */}
      <section id="contact" style={section}>
        <div style={wrap}>
          <div
            style={{
              ...card,
              backgroundColor: colors.navy,
              borderColor: colors.navy,
              color: "var(--color-surface-soft)",
              padding: "2rem",
            }}
          >
            <h2 style={{ ...h2, color: "#FFFFFF" }}>
              Want this for your school?
            </h2>
            <p style={{ color: "var(--color-border-hover)", maxWidth: 640, margin: "0 0 1.25rem" }}>
              Tell us your school name, city and roughly how many students you
              have, and we will explain the next steps. Pricing is shared on
              request — nothing is charged from this page.
            </p>
            {/* Placeholder contact details: replace before publishing. */}
            <p style={{ margin: "0 0 1.25rem", color: "var(--color-border)" }}>
              Contact: [name / phone / WhatsApp / email — to be added]
            </p>
            <a
              href="#"
              style={btnPrimary}
              aria-label="Contact us (details coming soon)"
            >
              Contact us (coming soon)
            </a>
          </div>
        </div>
      </section>

      <footer
        style={{
          borderTop: `1px solid ${colors.border}`,
          padding: "1.5rem 0 2.5rem",
          color: colors.textSecondary,
          fontSize: "0.9rem",
        }}
      >
        <div style={wrap}>
          <p style={{ margin: 0 }}>
            School Fee Manager — fee generation, counter collection, receipts,
            dues, expenses and reports for school offices.
          </p>
        </div>
      </footer>
    </main>
  );
}
