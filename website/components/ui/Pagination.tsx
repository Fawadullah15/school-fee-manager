"use client";
import React from "react";
import { Button } from "@/components/ui/Button";
import { useLanguage } from "@/lib/i18n-context";

/** Shared pager for API-paginated lists. Renders nothing for a single
 * page. Buttons keep 44px targets; layout wraps on narrow screens. */
export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  total?: number;
  itemLabel?: string;
  isLoading?: boolean;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, total, itemLabel = "records", isLoading = false, onPageChange }) => {
  const { tl } = useLanguage();
  if (totalPages <= 1) return null;
  const safePage = Math.min(Math.max(1, page), totalPages);
  return (
    <nav aria-label={tl("Page")} style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", justifyContent: "space-between", padding: "0.75rem 0" }}>
      <span style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }} aria-live="polite">
        {tl("Page")} <strong>{safePage}</strong> {tl("of")} <strong>{totalPages}</strong>
        {total !== undefined ? ` (${total} ${tl("Total")} ${tl(itemLabel)})` : ""}
      </span>
      <span style={{ display: "flex", gap: "0.5rem" }}>
        <Button variant="outline" disabled={safePage <= 1 || isLoading}
          onClick={() => onPageChange(safePage - 1)} aria-label={tl("Previous")}>Previous</Button>
        <Button variant="outline" disabled={safePage >= totalPages || isLoading}
          onClick={() => onPageChange(safePage + 1)} aria-label={tl("Next")}>Next</Button>
      </span>
    </nav>
  );
};
export default Pagination;
