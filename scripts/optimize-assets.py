#!/usr/bin/env python3
"""
Upright Fence LLC — Visual Asset Optimization Pipeline
Reads source JPEGs (read-only) from assets/ and generates web-optimized WebP/JPEG
variants (<150 KB hard cap), a branded 1200x630 Open Graph cover, crisp SVG favicon,
and supersampled 180x180 Apple Touch Icon inside assets/img/.
"""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
OUT_DIR = ASSETS_DIR / "img"

HARD_CAP_BYTES = 150_000
TARGET_CAP_BYTES = 145_000


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def save_under_budget(
    img: Image.Image,
    dest: Path,
    fmt: str,
    max_bytes: int = TARGET_CAP_BYTES,
    start_q: int = 80,
    min_q: int = 42,
) -> tuple[int, int]:
    """Encode image in memory stepping down quality until under max_bytes."""
    rgb = img.convert("RGB")
    chosen_bytes = b""
    chosen_q = min_q

    for q in range(start_q, min_q - 1, -3):
        buf = io.BytesIO()
        if fmt.upper() == "WEBP":
            rgb.save(buf, format="WEBP", quality=q, method=6)
        elif fmt.upper() == "JPEG":
            rgb.save(
                buf,
                format="JPEG",
                quality=q,
                optimize=True,
                progressive=True,
                subsampling="4:2:0",
            )
        else:
            raise ValueError(f"Unsupported budget format: {fmt}")

        data = buf.getvalue()
        chosen_bytes = data
        chosen_q = q
        if len(data) <= max_bytes:
            break

    if len(chosen_bytes) > HARD_CAP_BYTES:
        raise RuntimeError(
            f"Asset budget exceeded for {dest.name}: {len(chosen_bytes)} bytes > {HARD_CAP_BYTES} bytes"
        )

    dest.write_bytes(chosen_bytes)
    return len(chosen_bytes), chosen_q


def resize_exact(src: Image.Image, width: int, height: int) -> Image.Image:
    return src.resize((width, height), Image.Resampling.LANCZOS)


def draw_brand_emblem(draw: ImageDraw.ImageDraw, x: int, y: int, size: int) -> None:
    """Draw the Upright Fence 3-post + 2-rail architectural emblem inside a square."""
    scale = size / 24.0
    r = max(1, round(1.0 * scale))
    # Left cedar post
    draw.rounded_rectangle(
        [x + 3 * scale, y + 4 * scale, x + 6.5 * scale, y + 20 * scale],
        radius=r,
        fill="#CB7A43",
    )
    # Center white post (taller architectural spear/center)
    draw.rounded_rectangle(
        [x + 10.25 * scale, y + 2 * scale, x + 13.75 * scale, y + 20 * scale],
        radius=r,
        fill="#FFFFFF",
    )
    # Right cedar post
    draw.rounded_rectangle(
        [x + 17.5 * scale, y + 4 * scale, x + 21.0 * scale, y + 20 * scale],
        radius=r,
        fill="#CB7A43",
    )
    # Horizontal rails
    rail_r = max(1, round(0.6 * scale))
    draw.rounded_rectangle(
        [x + 2 * scale, y + 9 * scale, x + 22 * scale, y + 11.2 * scale],
        radius=rail_r,
        fill="#B66632",
    )
    draw.rounded_rectangle(
        [x + 2 * scale, y + 15 * scale, x + 22 * scale, y + 17.2 * scale],
        radius=rail_r,
        fill="#B66632",
    )


def build_og_cover(hero_src: Image.Image, dest: Path) -> tuple[int, int]:
    """Generate a branded 1200x630 Open Graph cover image under 150 KB."""
    canvas = ImageOps.fit(
        hero_src.convert("RGB"),
        (1200, 630),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.45),
    )

    overlay = Image.new("RGBA", (1200, 630), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)

    # Subtle top gradient for contrast + crisp architectural dark-slate bottom banner
    odraw.rectangle([0, 424, 1200, 630], fill=(19, 26, 31, 240))
    odraw.rectangle([0, 420, 1200, 426], fill=(182, 102, 50, 255))

    # Emblem badge
    odraw.rounded_rectangle([54, 464, 134, 544], radius=14, fill=(26, 35, 41, 255), outline=(203, 122, 67, 255), width=3)
    draw_brand_emblem(odraw, 68, 478, 52)

    font_title = load_font(40, bold=True)
    font_sub = load_font(22, bold=False)
    font_meta = load_font(20, bold=True)

    odraw.text((160, 462), "UPRIGHT FENCE LLC", fill=(255, 255, 255, 255), font=font_title)
    odraw.text(
        (160, 514),
        "Dayton & Miami Valley Residential, Commercial & Automatic Gates",
        fill=(214, 221, 226, 255),
        font=font_sub,
    )
    odraw.text(
        (160, 554),
        "5.0★ Google (54+ Reviews)  •  BBB A+ Accredited  •  (937) 802-4080  •  uprightfence.com",
        fill=(203, 122, 67, 255),
        font=font_meta,
    )

    composed = Image.alpha_composite(canvas.convert("RGBA"), overlay).convert("RGB")
    return save_under_budget(composed, dest, "JPEG", max_bytes=TARGET_CAP_BYTES, start_q=78, min_q=48)


def build_favicon_svg(dest: Path) -> int:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Upright Fence LLC">
  <rect width="64" height="64" rx="14" fill="#1A2329"/>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#B66632" stroke-width="2" opacity="0.65"/>
  <g transform="translate(8 8) scale(2)">
    <rect x="3" y="4" width="3.5" height="16" rx="1" fill="#CB7A43"/>
    <rect x="10.25" y="2" width="3.5" height="18" rx="1" fill="#FFFFFF"/>
    <rect x="17.5" y="4" width="3.5" height="16" rx="1" fill="#CB7A43"/>
    <rect x="2" y="9" width="20" height="2.2" rx="0.6" fill="#B66632"/>
    <rect x="2" y="15" width="20" height="2.2" rx="0.6" fill="#B66632"/>
  </g>
</svg>
"""
    data = svg.encode("utf-8")
    dest.write_bytes(data)
    return len(data)


def build_apple_touch_icon(dest: Path) -> int:
    """Render 4x supersampled 720x720 emblem and downscale to 180x180 PNG."""
    hi = 720
    img = Image.new("RGBA", (hi, hi), (26, 35, 41, 255))
    draw = ImageDraw.Draw(img)

    # Subtle architectural cedar inner border
    draw.rounded_rectangle([24, 24, hi - 24, hi - 24], radius=120, outline=(182, 102, 50, 210), width=16)
    draw_brand_emblem(draw, 110, 110, 500)

    final_img = img.convert("RGB").resize((180, 180), Image.Resampling.LANCZOS)
    final_img.save(dest, format="PNG", optimize=True)
    return dest.stat().st_size


def open_oriented_image(path: Path) -> Image.Image:
    """Open an image and normalize EXIF Orientation tags into pixel coordinates."""
    with Image.open(path) as img:
        transposed = ImageOps.exif_transpose(img)
        return transposed.copy()


def main() -> int:
    hero_path = ASSETS_DIR / "hero-cedar-fence.jpg"
    gate_path = ASSETS_DIR / "commercial-auto-gate.jpg"

    for p in (hero_path, gate_path):
        if not p.exists():
            print(f"[optimize-assets] ERROR: Missing source image: {p}", file=sys.stderr)
            return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    report: list[tuple[str, str, int, str]] = []

    hero_src = open_oriented_image(hero_path)
    try:
        hero_960 = resize_exact(hero_src, 960, 536)
        hero_800 = resize_exact(hero_src, 800, 447)

        size, q = save_under_budget(hero_960, OUT_DIR / "hero-cedar-fence.webp", "WEBP", start_q=76)
        report.append(("hero-cedar-fence.webp", "960x536", size, f"q={q}"))

        size, q = save_under_budget(hero_800, OUT_DIR / "hero-cedar-fence-800.webp", "WEBP", start_q=78)
        report.append(("hero-cedar-fence-800.webp", "800x447", size, f"q={q}"))

        size, q = save_under_budget(hero_960, OUT_DIR / "hero-cedar-fence.jpg", "JPEG", start_q=76)
        report.append(("hero-cedar-fence.jpg", "960x536", size, f"q={q}"))

        size, q = build_og_cover(hero_src, OUT_DIR / "og-cover.jpg")
        report.append(("og-cover.jpg", "1200x630", size, f"q={q}"))
    finally:
        hero_src.close()

    gate_src = open_oriented_image(gate_path)
    try:
        gate_960 = resize_exact(gate_src, 960, 717)
        gate_800 = resize_exact(gate_src, 800, 597)

        size, q = save_under_budget(gate_960, OUT_DIR / "commercial-auto-gate.webp", "WEBP", start_q=78)
        report.append(("commercial-auto-gate.webp", "960x717", size, f"q={q}"))

        size, q = save_under_budget(gate_800, OUT_DIR / "commercial-auto-gate-800.webp", "WEBP", start_q=78)
        report.append(("commercial-auto-gate-800.webp", "800x597", size, f"q={q}"))

        size, q = save_under_budget(gate_960, OUT_DIR / "commercial-auto-gate.jpg", "JPEG", start_q=78)
        report.append(("commercial-auto-gate.jpg", "960x717", size, f"q={q}"))
    finally:
        gate_src.close()

    fav_size = build_favicon_svg(OUT_DIR / "favicon.svg")
    report.append(("favicon.svg", "vector", fav_size, "svg"))

    touch_size = build_apple_touch_icon(OUT_DIR / "apple-touch-icon.png")
    report.append(("apple-touch-icon.png", "180x180", touch_size, "png"))

    # Final hard verification pass on all generated WebP/JPEG outputs
    for name, dims, size, meta in report:
        print(f"[optimize-assets] {name:30s} {dims:10s} {size:7d} B ({size/1024:6.1f} KiB) [{meta}]")
        if name.endswith((".webp", ".jpg")) and size > HARD_CAP_BYTES:
            print(f"[optimize-assets] FAIL: {name} exceeds {HARD_CAP_BYTES} bytes", file=sys.stderr)
            return 1

    print(f"[optimize-assets] OK — generated {len(report)} assets in {OUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
