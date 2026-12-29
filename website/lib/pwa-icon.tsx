import { ImageResponse } from "next/og";

/**
 * PWA icons generated from text source at build time.
 *
 * The PNGs used to live in public/icons/, but binary files cannot
 * ship through the UTF-8 snapshot push, so each icon URL
 * (/icons/icon-192.png, icon-512.png, maskable-512.png,
 * apple-touch-icon.png) is now a force-static route handler
 * (app/icons/<name>/route.tsx) that renders this design with
 * ImageResponse. With output:"export" the build writes real PNG
 * files to out/icons/, so the manifest, layout metadata, service
 * worker precache and push notifications keep the exact same URLs.
 * Design matches public/icons/icon.svg (brand-blue field, white
 * rounded square, blue "S", teal accent dot).
 */
export function pwaIcon(size: number, maskable = false) {
  // Maskable icons are cropped by the OS, so keep the mark inside
  // the central safe zone with a larger inset.
  const inset = Math.round(size * (maskable ? 0.21 : 0.14));
  const box = size - inset * 2;
  const dot = Math.round(size * 0.045);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#2563EB",
        }}
      >
        <div
          style={{
            width: box,
            height: box,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            background: "#FFFFFF",
            borderRadius: Math.round(box * 0.17),
            color: "#2563EB",
            fontSize: Math.round(box * 0.58),
            fontWeight: 700,
          }}
        >
          S
          <div
            style={{
              position: "absolute",
              top: Math.round(box * 0.1),
              right: Math.round(box * 0.1),
              width: dot,
              height: dot,
              borderRadius: dot,
              background: "#06B6D4",
            }}
          />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
