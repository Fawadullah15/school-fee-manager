"use client";

import { useLanguage } from "@/lib/i18n-context";

/** Skip-to-content link; client component so its label follows
 *  the language setting (RootLayout itself is a server component). */
export function SkipLink() {
  const { tl } = useLanguage();
  return (
    <a href="#main-content" className="skip-link">
      {tl("Skip to main content")}
    </a>
  );
}
