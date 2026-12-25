"use client";
import React from "react";
import { usePathname } from "next/navigation";

/** Subtle route-change fade/slide (see .page-transition in globals.css).
 * Keying by pathname replays it per navigation; transform/opacity only,
 * so it causes no layout shift. Disabled under prefers-reduced-motion. */
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-transition">
      {children}
    </div>
  );
}
