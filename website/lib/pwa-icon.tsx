import { ImageResponse } from "next/og";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";

/**
 * PWA icons generated from text source at build time: Fawadullah's
 * metallic Q emblem (lib/logo-q.ts, embedded data URI) on white.
 * Binary files cannot ship through the UTF-8 snapshot push, so each
 * icon URL is a force-static route handler rendering this design;
 * with output:"export" the build writes real PNGs to out/icons/.
 */
export function pwaIcon(size: number, maskable = false) {
  const inset = Math.round(size * (maskable ? 0.16 : 0.04));
  const box = size - inset * 2;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FFFFFF",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_Q_DATA_URI} width={box} height={box} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
