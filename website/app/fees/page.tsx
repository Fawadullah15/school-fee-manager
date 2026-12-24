"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function FeesLegacyRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/settings/fees");
  }, [router]);

  return null;
}
