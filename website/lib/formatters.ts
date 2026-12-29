/**
 * Utility functions for consistent financial currency, numbers, and local date representations.
 * Prevents floating point display bugs and standardizes Pakistani Rupee and 12-hour local time formatting.
 */

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount) || amount === 0) {
    return "Rs. 0";
  }

  // Handle integers vs decimals
  const isInteger = Number.isInteger(amount) || amount % 1 === 0;
  const formattedNumber = new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: isInteger ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

  return `Rs. ${formattedNumber}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return "0";
  }
  return new Intl.NumberFormat("en-PK").format(value);
}

export function formatDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";

  try {
    const dateObj = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(dateObj.getTime())) {
      return String(dateInput);
    }
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(dateObj);
  } catch {
    return String(dateInput);
  }
}

/**
 * Date for print documents in the active language. Urdu mode uses
 * an Urdu month name with Latin digits ("20 دسمبر 2026") so the
 * RTL line does not bidi-reorder an English "20 Dec 2026" into
 * "Dec 2026 20". Unparseable values pass through unchanged (the
 * caller wraps them in <bdi> so their order is preserved).
 */
export function formatPrintDate(
  dateInput: string | Date | null | undefined,
  language: "en" | "ur"
): string {
  if (!dateInput) return "—";
  const dateObj = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(dateObj.getTime())) return String(dateInput);
  if (language !== "ur") return String(dateInput);
  try {
    return new Intl.DateTimeFormat("ur-PK-u-nu-latn", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dateObj);
  } catch {
    return String(dateInput);
  }
}

/**
 * Format any ISO UTC or datetime string into the user's Windows local system timezone
 * in 12-hour format with AM/PM (e.g., "18 Aug 2026, 7:35 PM" or "19 Aug 2026, 10:32 AM").
 */
export function formatLocalDateTime12Hour(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";

  try {
    let dateStr = String(dateInput).trim();
    // If it is an ISO string without 'Z' or timezone offset, append 'Z' so it is treated as UTC
    if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(dateStr)) {
      if (!dateStr.endsWith("Z") && !/[+-]\d{2}:?\d{2}$/.test(dateStr)) {
        dateStr = dateStr.replace(" ", "T") + "Z";
      }
    }
    const dateObj = typeof dateInput === "object" && dateInput instanceof Date ? dateInput : new Date(dateStr);
    if (isNaN(dateObj.getTime())) {
      return String(dateInput);
    }

    const day = dateObj.toLocaleDateString(undefined, { day: "numeric" });
    const month = dateObj.toLocaleDateString(undefined, { month: "short" });
    const year = dateObj.toLocaleDateString(undefined, { year: "numeric" });
    const time = dateObj.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    return `${day} ${month} ${year}, ${time}`;
  } catch {
    return String(dateInput);
  }
}

/**
 * Safely strips script tags, HTML tags, and dangerous markup from user text,
 * returning clean, human-readable plain text without showing raw code tags.
 */
export function sanitizeText(text?: string | null): string {
  if (!text) return "";
  let clean = String(text);
  // Remove script and style tags along with their content
  clean = clean.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
  clean = clean.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
  // Remove any remaining HTML tags
  clean = clean.replace(/<[^>]+>/g, "");
  // Normalize whitespace
  return clean.replace(/\s+/g, " ").trim();
}

/**
 * Safely extracts a single uppercase avatar character from a name,
 * stripping any HTML/script tags if present.
 */
export function getAvatarInitial(name?: string | null): string {
  if (!name) return "?";
  const clean = sanitizeText(name);
  if (clean.length > 0) {
    return clean.charAt(0).toUpperCase();
  }
  return "?";
}

