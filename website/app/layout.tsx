import type { Metadata, Viewport } from "next";
import "@/app/globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/lib/auth-context";
import { LicensingProvider } from "@/lib/licensing-context";
import { LanguageProvider } from "@/lib/i18n-context";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";

export const metadata: Metadata = {
  title: "School Fee Management System",
  description: "Offline-First Fee Management System for School Administrative Staff",
  // Phase 5 PWA: installable app (manifest + icons in public/).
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
    <html lang="en">
      {/* No external font requests: offline-first. Urdu uses the
          system Nastaliq/Naskh fallbacks in globals.css. */}
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <ErrorBoundary>
          <LanguageProvider>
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
