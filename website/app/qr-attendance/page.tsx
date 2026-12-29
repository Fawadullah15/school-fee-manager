"use client";

/**
 * Phase 6B: QR Attendance.
 * - Scan: camera via the browser BarcodeDetector API when available
 *   (Chrome/Android), with manual code entry as the always-available
 *   fallback. Scanning marks the student Present today; scanning the
 *   same card again is safe (reported as already marked).
 * - Printable cards: generate codes for a class and print one QR card
 *   per student (name, class, code for manual entry).
 */
import React, { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getAvailableClasses } from "@/lib/api";
import {
  fetchStudentQrObjectUrl, generateQrCodes, rotateQrCode, scanQrCode,
} from "@/lib/phase6b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function QrAttendancePage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const [cards, setCards] = useState<any[]>([]);
  const [qrUrls, setQrUrls] = useState<Record<number, string>>({});
  const [manualCode, setManualCode] = useState("");
  const [scans, setScans] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraSupported, setCameraSupported] = useState<boolean | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const qrUrlsRef = useRef<Record<number, string>>({});

  useEffect(() => {
    setCameraSupported(
      typeof window !== "undefined" && "BarcodeDetector" in window &&
      !!navigator.mediaDevices?.getUserMedia
    );
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setClassName(c[0]);
    }).catch(() => error(tl("Could not load classes")));
    return () => {
      stopCamera();
      Object.values(qrUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doScan = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    // Camera fires many times per second: ignore the same card briefly.
    const now = Date.now();
    if (lastScanRef.current.code === code &&
        now - lastScanRef.current.at < 3000) return;
    lastScanRef.current = { code, at: now };
    try {
      const result = await scanQrCode(code);
      setScans((prev) => [
        { ...result, at: new Date().toLocaleTimeString() }, ...prev,
      ].slice(0, 30));
      if (result.already_marked) {
        success(tlf("{0} already marked Present", result.student.full_name));
      } else {
        success(tlf("{0} marked Present", result.student.full_name));
      }
      setManualCode("");
    } catch (err: any) {
      error(err?.message || tl("QR code not recognised"));
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraOn(true);
      // Wait a tick so the <video> element exists.
      setTimeout(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        const Detector = (window as any).BarcodeDetector;
        const detector = new Detector({ formats: ["qr_code"] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            if (found && found.length && found[0].rawValue) {
              doScan(String(found[0].rawValue));
            }
          } catch { /* frame not ready; keep scanning */ }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }, 50);
    } catch {
      error("Camera could not be started. Use manual code entry.");
      setCameraOn(false);
    }
  };

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  };

  const loadCards = async () => {
    if (!className) return;
    setBusy(true);
    try {
      const data = await generateQrCodes(className, section.trim() || undefined);
      const students = data.students || [];
      setCards(students);
      Object.values(qrUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      const urls: Record<number, string> = {};
      await Promise.all(students.map(async (s: any) => {
        try { urls[s.id] = await fetchStudentQrObjectUrl(s.id); }
        catch { /* card still shows the typeable code */ }
      }));
      qrUrlsRef.current = urls;
      setQrUrls(urls);
      success(tlf("QR cards ready for {0} student(s)", students.length));
    } catch (err: any) {
      error(err?.message || tl("Could not generate QR codes"));
    }
    setBusy(false);
  };

  const rotate = async (card: any) => {
    if (!window.confirm(
      tlf("Issue a new QR card for {0}? ", card.full_name) +
      tl("The old printed card will stop working."))) return;
    try {
      await rotateQrCode(card.id);
      success(tlf("New QR card issued for {0}", card.full_name));
      loadCards();
    } catch { error(tl("Could not issue a new QR card")); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div className="print:hidden">
          <h1 className="text-2xl font-bold">{tl("QR Attendance")}</h1>
          <p className="text-sm text-gray-500">{tl("Scan a student&apos;s QR card to mark them Present today. Scanning the same card twice is safe.")}</p>
        </div>

        <section className="border rounded p-4 space-y-3 bg-white print:hidden">
          <h2 className="text-lg font-semibold">{tl("Scan")}</h2>
          {cameraSupported ? (
            <div className="space-y-3">
              {cameraOn ? (
                <>
                  {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                  <video ref={videoRef} playsInline muted
                    className="w-full max-w-md rounded border bg-black"
                    style={{ aspectRatio: "4 / 3", objectFit: "cover" }} />
                  <div>
                    <Button variant="outline" onClick={stopCamera}>
                      {tl("Stop camera")} </Button>
                  </div>
                </>
              ) : (
                <Button onClick={startCamera}>{tl("Start camera scan")}</Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-600">{tl("Camera scanning is not available in this browser. Type the code printed under the QR card instead.")}</p>
          )}
          <form className="flex flex-wrap gap-2 items-end"
            onSubmit={(e) => { e.preventDefault(); doScan(manualCode); }}>
            <label className="text-sm flex-1 min-w-[220px]">
              {tl("Manual code entry")} <input className={inputCls} value={manualCode}
                placeholder={tl("e.g. AB3D-EF5G-HJ7K")}
                onChange={(e) => setManualCode(e.target.value)} />
            </label>
            <Button type="submit">{tl("Mark Present")}</Button>
          </form>
          {!!scans.length && (
            <ul className="text-sm space-y-1">
              {scans.map((scan, i) => (
                <li key={i} className="border rounded px-3 py-2">
                  <span className="font-medium">
                    {scan.student.full_name}
                  </span>{" "}
                  ({scan.student.class_name}
                  {scan.student.section ? ` ${scan.student.section}` : ""}) —{" "}
                  {scan.already_marked
                    ? tl("already marked Present")
                    : tl("marked Present")}{" "}
                  <span className="text-gray-500">{scan.at}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border rounded p-4 space-y-3 bg-white">
          <div className="flex flex-wrap gap-3 items-end print:hidden">
            <h2 className="text-lg font-semibold w-full">
              {tl("Printable QR cards")} </h2>
            <label className="text-sm">{tl("Class")} <select className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
                value={className}
                onChange={(e) => setClassName(e.target.value)}>
                {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
                {!classes.length && <option value="">{tl("Loading…")}</option>}
              </select>
            </label>
            <label className="text-sm">{tl("Section (optional)")} <input className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
                value={section} placeholder={tl("Blank = all")}
                onChange={(e) => setSection(e.target.value)} />
            </label>
            <Button onClick={loadCards} disabled={busy || !className}>
              {tl("Generate / load cards")} </Button>
            {!!cards.length && (
              <Button variant="outline" onClick={() => window.print()}>
                {tl("Print cards")} </Button>
            )}
          </div>

          {!!cards.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {cards.map((card) => (
                <div key={card.id}
                  className="border rounded p-3 text-center break-inside-avoid">
                  {qrUrls[card.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={qrUrls[card.id]} alt={tlf("QR code for {0}", card.full_name)}
                      className="mx-auto" width={140} height={140} loading="lazy" decoding="async" />
                  ) : (
                    <div className="mx-auto flex items-center justify-center border"
                      style={{ width: 140, height: 140 }}>{tl("QR")}</div>
                  )}
                  <div className="font-semibold mt-2">{card.full_name}</div>
                  <div className="text-sm text-gray-600">
                    {card.class_name}
                    {card.section ? ` ${card.section}` : ""} · {card.student_id}
                  </div>
                  <div className="text-sm font-mono">{card.display_code}</div>
                  <button type="button"
                    className="mt-2 px-3 py-2 border rounded min-h-[44px] text-sm print:hidden"
                    onClick={() => rotate(card)}>
                    {tl("New card")} </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-600 print:hidden">{tl("Choose a class and generate cards. Codes stay the same until you issue a new card for a student.")}</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
