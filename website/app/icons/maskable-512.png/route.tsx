import { pwaIcon } from "@/lib/pwa-icon";

// Generated at build time (static export writes out/icons/maskable-512.png);
// see lib/pwa-icon.tsx. No binary icon in the repo.
export const dynamic = "force-static";

export function GET() {
  return pwaIcon(512, true);
}
