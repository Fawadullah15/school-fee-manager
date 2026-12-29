import type { Metadata, Viewport } from "next";
import { Noto_Nastaliq_Urdu } from "next/font/google";
import "@/app/globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/lib/auth-context";
import { LicensingProvider } from "@/lib/licensing-context";
import { LanguageProvider } from "@/lib/i18n-context";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { SkipLink } from "@/components/layout/SkipLink";

// Urdu font via next/font/google: downloaded at BUILD time and
// self-hosted in the static output (no runtime Google request, no
// binary font in the repo). preload is off and only the arabic
// subset ships, so English pages pay nothing; the browser fetches
// the font only when Urdu glyphs render, and the pre-paint script
// below warms it immediately when Urdu is the saved language.
const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--font-nastaliq",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "School Fee Management System",
  description: "Offline-First Fee Management System for School Administrative Staff",
  // Phase 5 PWA: installable app (manifest in public/, icons
  // generated at build time by app/icons/*/route.tsx).
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Fee Manager",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#111827",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={nastaliq.variable} suppressHydrationWarning>
      <head>
        {/* Pre-paint language: derive lang AND dir from the one
            saved choice before first paint, so no shell can render
            English content mirrored in an Urdu RTL layout (or the
            reverse). Legacy/stale values normalize exactly like
            lib/language-state.ts normalizeLanguage and self-heal in
            storage; keep the two in sync. Nastaliq is warmed only
            when Urdu is active (self-hosted build asset, no
            external request, English pays nothing). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var s=localStorage.getItem('sfm_language');var v=(s||'').trim().toLowerCase();var l=(v==='ur'||v==='urdu'||v.indexOf('ur-')===0||v.indexOf('ur_')===0)?'ur':'en';if(s!==null&&s!==l)localStorage.setItem('sfm_language',l);var d=document.documentElement;d.lang=l;d.dir=(l==='ur'?'rtl':'ltr');if(l==='ur'&&document.fonts){var fam=(getComputedStyle(d).getPropertyValue('--font-nastaliq')||'').split(',')[0];if(fam){document.fonts.load('400 16px '+fam,'\u0627\u0631\u062f\u0648');document.fonts.load('700 16px '+fam,'\u0627\u0631\u062f\u0648');}}}catch(e){}",
          }}
        />
      </head>
      <body>
        <ErrorBoundary>
          <LanguageProvider>
            <SkipLink />
            <ToastProvider>
              <ThemeProvider>
                <LicensingProvider>
                  <AuthProvider>{children}</AuthProvider>
                  <ServiceWorkerRegister />
                </LicensingProvider>
              </ThemeProvider>
            </ToastProvider>
          </LanguageProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
