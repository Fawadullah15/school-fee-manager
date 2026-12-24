import type { Metadata } from "next";
import "@/app/globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/lib/auth-context";
import { LicensingProvider } from "@/lib/licensing-context";
import { LanguageProvider } from "@/lib/i18n-context";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

export const metadata: Metadata = {
  title: "School Fee Management System",
  description: "Offline-First Fee Management System for School Administrative Staff",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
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
                </LicensingProvider>
              </ThemeProvider>
            </ToastProvider>
          </LanguageProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
