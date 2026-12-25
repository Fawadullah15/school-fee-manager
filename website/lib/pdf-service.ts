/**
 * Shared PDF & Native System Printing Service
 * Provides unified, bulletproof PDF streaming, opening, and direct physical printing
 * across Voucher Customization, Fee Generation, Reports, and Receipts.
 *
 * Invokes native system/OS print dialog directly (WebView2 / Chromium native print)
 * without requiring the user to open a separate viewer tab and press Ctrl+P.
 */

import { fetchWithTimeout, getApiBaseUrl, getAuthToken } from "@/lib/api";

export interface PDFActionOptions {
  fileId: string;
  filename?: string;
  autoPrint?: boolean;
}

/**
 * Resolves an authenticated absolute URL for downloading / streaming custom voucher PDFs.
 */
export function getCustomVoucherPDFDownloadUrl(fileId: string): string {
  const safeId = fileId.replace(/^preview_/, "preview_");
  const token = getAuthToken();
  const base = getApiBaseUrl();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${base}/voucher-templates/download-pdf/${safeId}${tokenQuery}`;
}

/**
 * Resolves an authenticated absolute URL for legacy/standard voucher downloads.
 */
export function getVoucherPDFDownloadUrl(voucherId: string): string {
  const token = getAuthToken();
  const base = getApiBaseUrl();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${base}/vouchers/download/${voucherId}${tokenQuery}`;
}

/**
 * Fetches the PDF binary as a Blob with authorization headers and returns an object URL.
 */
export async function fetchPDFBlobUrl(fileId: string): Promise<string> {
  const url = getCustomVoucherPDFDownloadUrl(fileId);
  const token = getAuthToken();

  const headers: HeadersInit = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetchWithTimeout(url, { headers }, 60000);
  if (!response.ok) {
    throw new Error(`Failed to retrieve PDF document (HTTP ${response.status}).`);
  }

  const blob = await response.blob();
  const pdfBlob = new Blob([blob], { type: "application/pdf" });
  return URL.createObjectURL(pdfBlob);
}

/**
 * Directly triggers the native system/OS printer selection dialog for a generated PDF document.
 * 
 * User Flow:
 * Click Print -> Native/system printer dialog opens -> User selects printer/options -> User clicks Print.
 * Does NOT require the user to manually open the PDF viewer and press Ctrl+P.
 */
export async function printPDFDocument(fileId: string): Promise<void> {
  try {
    const blobUrl = await fetchPDFBlobUrl(fileId);

    return new Promise<void>((resolve) => {
      let printFrame = document.getElementById("sfm-native-print-frame") as HTMLIFrameElement;
      if (!printFrame) {
        printFrame = document.createElement("iframe");
        printFrame.id = "sfm-native-print-frame";
        printFrame.style.position = "fixed";
        printFrame.style.right = "0";
        printFrame.style.bottom = "0";
        printFrame.style.width = "0";
        printFrame.style.height = "0";
        printFrame.style.border = "none";
        printFrame.style.visibility = "hidden";
        document.body.appendChild(printFrame);
      }

      printFrame.src = blobUrl;
      printFrame.onload = () => {
        setTimeout(() => {
          try {
            printFrame.contentWindow?.focus();
            printFrame.contentWindow?.print();
            resolve();
          } catch (e) {
            console.warn("Iframe print error, falling back to window open:", e);
            window.open(blobUrl, "_blank");
            resolve();
          }
        }, 300);
      };
      printFrame.onerror = () => {
        window.open(blobUrl, "_blank");
        resolve();
      };
    });
  } catch (err) {
    console.error("Direct PDF print failed, falling back to direct URL:", err);
    const downloadUrl = getCustomVoucherPDFDownloadUrl(fileId);
    window.open(downloadUrl, "_blank");
  }
}

/**
 * Opens the PDF document in a new browser tab / window.
 */
export async function openPDFInNewTab(fileId: string, filename?: string): Promise<void> {
  try {
    const blobUrl = await fetchPDFBlobUrl(fileId);
    const win = window.open(blobUrl, "_blank");
    if (!win) {
      const downloadUrl = getCustomVoucherPDFDownloadUrl(fileId);
      window.location.href = downloadUrl;
    }
  } catch (err) {
    const downloadUrl = getCustomVoucherPDFDownloadUrl(fileId);
    window.open(downloadUrl, "_blank");
  }
}

/**
 * Triggers an immediate file download in the browser.
 */
export async function downloadPDFDocument(fileId: string, filename: string = "voucher.pdf"): Promise<void> {
  try {
    const blobUrl = await fetchPDFBlobUrl(fileId);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    const downloadUrl = getCustomVoucherPDFDownloadUrl(fileId);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
