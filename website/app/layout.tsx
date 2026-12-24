import type { Metadata } from "next";
import "@/app/globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/lib/auth-context";
import { LicensingProvider } from "@/lib/licensing-context";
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
      <body>
        <ErrorBoundary>
          <ToastProvider>
            <ThemeProvider>
              <LicensingProvider>
                <AuthProvider>
                  {children}
                </AuthProvider>
              </LicensingProvider>
            </ThemeProvider>
          </ToastProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}


