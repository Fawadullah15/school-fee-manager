import { pwaIcon } from "@/lib/pwa-icon";

// Generated at build time (static export writes out/icons/apple-touch-icon.png);
// see lib/pwa-icon.tsx. No binary icon in the repo.
export const dynamic = "force-static";

export function GET() {
  return pwaIcon(180, false);
}
