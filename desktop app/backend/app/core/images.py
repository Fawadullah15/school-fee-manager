"""WebP conversion for image uploads (logo / branding / ID-card photo).

Pillow is optional at runtime: if it is importable, PNG/JPG (and oversized
WebP) data URIs are decoded, dimension-capped and re-encoded as WebP --
typically far smaller in the database than the original PNG. If Pillow is
missing or the payload cannot be decoded, the original value is returned
unchanged (graceful fallback; uploads never break because of this).

Parent: add ``Pillow>=10.0.0,<13.0.0`` to requirements.txt to enable it
in production (this stream does not own requirements.txt).

SVG is always returned as-is (vector; converting would rasterise it).
Remote http(s) URLs are returned as-is (never fetched server-side).
"""
import base64
import io
import logging
import re
from typing import Optional

logger = logging.getLogger(__name__)

_DATA_URI = re.compile(
    r"^data:image/(png|jpe?g|webp|gif|bmp);base64,(.+)$",
    re.IGNORECASE | re.DOTALL,
)

# Logos/photos never need to be larger than this on screen or print.
MAX_DIMENSION = 1024
WEBP_QUALITY = 82


def pillow_available() -> bool:
    try:
        import PIL  # noqa: F401
        return True
    except Exception:
        return False


def convert_data_uri_to_webp(
    value: Optional[str],
    max_dimension: int = MAX_DIMENSION,
    quality: int = WEBP_QUALITY,
) -> Optional[str]:
    """Return a WebP data URI for a raster image data URI, else ``value``.

    Fallback (returns input unchanged): not a data URI, SVG, Pillow not
    installed, undecodable bytes, or the WebP result is not smaller than
    an already-small original within the dimension cap.
    """
    if not value or not isinstance(value, str):
        return value
    match = _DATA_URI.match(value.strip())
    if not match:
        return value  # SVG, remote URL, or anything else: keep as-is
    try:
        from PIL import Image
    except Exception:
        return value
    try:
        raw = base64.b64decode(match.group(2), validate=False)
        if len(raw) > 8 * 1024 * 1024:
            return value
        with Image.open(io.BytesIO(raw)) as img:
            # Decompression-bomb guard: reject absurd pixel counts
            # before decoding the full bitmap.
            if img.size[0] * img.size[1] > 40_000_000:
                logger.warning("Image rejected: too many pixels %s", img.size)
                return value
            img.load()
            # Animated GIFs: keep only the first frame (logo/photo use).
            if getattr(img, "is_animated", False):
                img.seek(0)
            if img.mode in ("RGBA", "LA") or (
                img.mode == "P" and "transparency" in img.info
            ):
                img = img.convert("RGBA")
            elif img.mode != "RGB":
                img = img.convert("RGB")
            if max(img.size) > max_dimension:
                img.thumbnail((max_dimension, max_dimension))
            out = io.BytesIO()
            img.save(out, format="WEBP", quality=quality, method=4)
        encoded = base64.b64encode(out.getvalue()).decode("ascii")
        webp_uri = f"data:image/webp;base64,{encoded}"
        # Already-WebP and not shrunk: keep the original bytes.
        if match.group(1).lower() == "webp" and len(webp_uri) >= len(value):
            return value
        return webp_uri
    except Exception:
        logger.warning("WebP conversion failed; keeping original image",
                       exc_info=True)
        return value
