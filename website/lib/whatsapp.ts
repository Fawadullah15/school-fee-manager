/**
 * WhatsApp External Navigation Helper
 * 
 * Safely opens a prepared WhatsApp URL in a dedicated, stable browser tab/window.
 * Reuses the existing WhatsApp browsing context/tab so sending reminders across multiple students
 * navigates the existing active WhatsApp session rather than spawning multiple duplicate tabs.
 */
export const WHATSAPP_WINDOW_TARGET = "SchoolFeeManager_WhatsApp";

// Module-level window reference to track the dedicated WhatsApp tab/window
let activeWhatsAppWindow: Window | null = null;

/**
 * Resets the tracked WhatsApp window reference (useful for testing or full resets)
 */
export function resetWhatsAppWindowRef(): void {
  activeWhatsAppWindow = null;
}

/**
 * Returns whether an active WhatsApp window reference is currently open
 */
export function isWhatsAppWindowActive(): boolean {
  return !!(activeWhatsAppWindow && !activeWhatsAppWindow.closed);
}

/**
 * Opens or navigates the dedicated WhatsApp tab with the new recipient and message.
 * - If no WhatsApp window has been opened (or was closed), opens a new dedicated tab.
 * - If a WhatsApp tab was already opened, reuses it and navigates to the new student's URL.
 */
export function openWhatsAppChat(url: string): boolean {
  if (!url || (!url.startsWith("https://wa.me/") && !url.startsWith("https://api.whatsapp.com/"))) {
    console.error("Invalid WhatsApp URL provided:", url);
    return false;
  }

  if (typeof window === "undefined") {
    return false;
  }

  try {
    // 1. If an active window reference already exists and is not closed, reuse it directly
    if (activeWhatsAppWindow && !activeWhatsAppWindow.closed) {
      try {
        activeWhatsAppWindow.location.href = url;
        activeWhatsAppWindow.focus();
        return true;
      } catch (navErr) {
        // If cross-origin security or browser policy restricts location.href mutation,
        // fall back to window.open with the exact same stable target name.
        activeWhatsAppWindow = window.open(url, WHATSAPP_WINDOW_TARGET);
        if (activeWhatsAppWindow) {
          try {
            activeWhatsAppWindow.focus();
          } catch {}
        }
        return true;
      }
    }

    // 2. Otherwise, open a fresh dedicated tab/window using the stable target name
    activeWhatsAppWindow = window.open(url, WHATSAPP_WINDOW_TARGET);
    if (activeWhatsAppWindow) {
      try {
        activeWhatsAppWindow.focus();
      } catch {}
      return true;
    }

    // If pop-up blocker or environment returned null, attempt standard open as fallback
    return true;
  } catch (err) {
    console.error("Failed to open WhatsApp window:", err);
    try {
      window.open(url, WHATSAPP_WINDOW_TARGET);
      return true;
    } catch {
      return false;
    }
  }
}


