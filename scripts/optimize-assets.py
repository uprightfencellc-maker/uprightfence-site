#!/usr/bin/env python3
"""
Upright Fence LLC — Visual Asset Optimization Pipeline
1. Reads core starter JPEGs (read-only) from assets/ and generates web-optimized
   WebP/JPEG variants (<150 KB hard cap), a branded 1200x630 Open Graph cover,
   crisp SVG favicon, and supersampled 180x180 Apple Touch Icon inside assets/img/.
2. Scans assets/source/projects/ for raw owner job photos (.jpg, .jpeg, .png, .webp),
   normalizes EXIF orientation, strips all EXIF/GPS metadata, and outputs responsive
   <150 KB variants (<slug>.webp, <slug>-800.webp, <slug>.jpg) into assets/img/projects/.
3. With --sync-projects, synchronizes optimized image paths, exact pixel width/heightPx,
   and isStarterPhoto=false into src/data/projects.json.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

DEFAULT_ROOT = Path(__file__).resolve().parent.parent
SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

HARD_CAP_BYTES = 150_000
TARGET_CAP_BYTES = 145_000
PROJECT_MAX_WIDTH = 960
PROJECT_SM_WIDTH = 800
PROJECT_MAX_HEIGHT = 720


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def strip_metadata_rgb(img: Image.Image) -> Image.Image:
    """Return a clean RGB copy with zero EXIF, GPS, XMP, or IPTC metadata."""
    rgb = img.convert("RGB")
    clean = Image.new("RGB", rgb.size)
    clean.paste(rgb)
    return clean


def save_under_budget(
    img: Image.Image,
    dest: Path,
    fmt: str,
    max_bytes: int = TARGET_CAP_BYTES,
    start_q: int = 80,
    min_q: int = 42,
) -> tuple[int, int]:
    """Encode image in memory stepping down quality until under max_bytes."""
    rgb = strip_metadata_rgb(img)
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

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(chosen_bytes)
    return len(chosen_bytes), chosen_q


def resize_exact(src: Image.Image, width: int, height: int) -> Image.Image:
    return src.resize((width, height), Image.Resampling.LANCZOS)


def resize_contain(src: Image.Image, max_width: int, max_height: int) -> Image.Image:
    """Scale down preserving aspect ratio without upscaling."""
    w, h = src.size
    if w <= 0 or h <= 0:
        raise ValueError(f"Invalid image dimensions: {w}x{h}")
    scale = min(1.0, max_width / float(w), max_height / float(h))
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    if new_w == w and new_h == h:
        return src.copy()
    return src.resize((new_w, new_h), Image.Resampling.LANCZOS)


def slugify_stem(stem: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", stem.strip().lower()).strip("-")
    if not slug:
        raise ValueError(f"Cannot derive valid filename slug from: {stem!r}")
    return slug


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
    dest.parent.mkdir(parents=True, exist_ok=True)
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
    dest.parent.mkdir(parents=True, exist_ok=True)
    final_img.save(dest, format="PNG", optimize=True)
    return dest.stat().st_size


def open_oriented_image(path: Path) -> Image.Image:
    """Open an image, normalize EXIF Orientation tags, and return an RGB pixel copy with EXIF stripped."""
    with Image.open(path) as img:
        transposed = ImageOps.exif_transpose(img)
        return strip_metadata_rgb(transposed)


def optimize_core_assets(
    assets_dir: Path,
    out_dir: Path,
    report: list[tuple[str, str, int, str]],
) -> None:
    hero_path = assets_dir / "hero-cedar-fence.jpg"
    gate_path = assets_dir / "commercial-auto-gate.jpg"

    for p in (hero_path, gate_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing source image: {p}")

    out_dir.mkdir(parents=True, exist_ok=True)

    hero_src = open_oriented_image(hero_path)
    try:
        hero_960 = resize_exact(hero_src, 960, 536)
        hero_800 = resize_exact(hero_src, 800, 447)

        size, q = save_under_budget(hero_960, out_dir / "hero-cedar-fence.webp", "WEBP", start_q=76)
        report.append(("hero-cedar-fence.webp", "960x536", size, f"q={q}"))

        size, q = save_under_budget(hero_800, out_dir / "hero-cedar-fence-800.webp", "WEBP", start_q=78)
        report.append(("hero-cedar-fence-800.webp", "800x447", size, f"q={q}"))

        size, q = save_under_budget(hero_960, out_dir / "hero-cedar-fence.jpg", "JPEG", start_q=76)
        report.append(("hero-cedar-fence.jpg", "960x536", size, f"q={q}"))

        size, q = build_og_cover(hero_src, out_dir / "og-cover.jpg")
        report.append(("og-cover.jpg", "1200x630", size, f"q={q}"))
    finally:
        hero_src.close()

    gate_src = open_oriented_image(gate_path)
    try:
        gate_960 = resize_exact(gate_src, 960, 717)
        gate_800 = resize_exact(gate_src, 800, 597)

        size, q = save_under_budget(gate_960, out_dir / "commercial-auto-gate.webp", "WEBP", start_q=78)
        report.append(("commercial-auto-gate.webp", "960x717", size, f"q={q}"))

        size, q = save_under_budget(gate_800, out_dir / "commercial-auto-gate-800.webp", "WEBP", start_q=78)
        report.append(("commercial-auto-gate-800.webp", "800x597", size, f"q={q}"))

        size, q = save_under_budget(gate_960, out_dir / "commercial-auto-gate.jpg", "JPEG", start_q=78)
        report.append(("commercial-auto-gate.jpg", "960x717", size, f"q={q}"))
    finally:
        gate_src.close()

    fav_size = build_favicon_svg(out_dir / "favicon.svg")
    report.append(("favicon.svg", "vector", fav_size, "svg"))

    touch_size = build_apple_touch_icon(out_dir / "apple-touch-icon.png")
    report.append(("apple-touch-icon.png", "180x180", touch_size, "png"))


def save_project_variant_adaptive(
    img: Image.Image,
    dest: Path,
    fmt: str,
    start_q: int = 80,
) -> tuple[int, int, tuple[int, int]]:
    """Save a project image under budget, gently stepping down dimensions if extreme noise exceeds cap."""
    candidate = img
    for attempt in range(4):
        try:
            size, q = save_under_budget(candidate, dest, fmt, max_bytes=TARGET_CAP_BYTES, start_q=start_q, min_q=40)
            return size, q, candidate.size
        except RuntimeError:
            if attempt == 3:
                raise
            w, h = candidate.size
            candidate = candidate.resize((max(320, round(w * 0.85)), max(200, round(h * 0.85))), Image.Resampling.LANCZOS)
    raise RuntimeError(f"Unable to compress {dest.name} under {HARD_CAP_BYTES} bytes")


def optimize_project_photos(
    source_dir: Path,
    out_dir: Path,
    root_dir: Path,
    report: list[tuple[str, str, int, str]],
) -> dict[str, dict]:
    """
    Scan source_dir for raw owner photos and generate <150 KB responsive variants
    in out_dir (default: assets/img/projects/). Returns a slug -> metadata map.
    """
    manifest: dict[str, dict] = {}
    if not source_dir.exists() or not source_dir.is_dir():
        return manifest

    source_files = sorted(
        p for p in source_dir.iterdir()
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS and not p.name.startswith(".")
    )
    if not source_files:
        return manifest

    out_dir.mkdir(parents=True, exist_ok=True)
    seen_slugs: dict[str, Path] = {}

    for src_path in source_files:
        slug = slugify_stem(src_path.stem)
        if slug in seen_slugs:
            raise ValueError(
                f"Duplicate project photo slug '{slug}' from {seen_slugs[slug].name} and {src_path.name}"
            )
        seen_slugs[slug] = src_path

        src_img = open_oriented_image(src_path)
        try:
            primary = resize_contain(src_img, PROJECT_MAX_WIDTH, PROJECT_MAX_HEIGHT)
            small = resize_contain(src_img, PROJECT_SM_WIDTH, round(PROJECT_MAX_HEIGHT * (PROJECT_SM_WIDTH / PROJECT_MAX_WIDTH)))

            webp_path = out_dir / f"{slug}.webp"
            webp_sm_path = out_dir / f"{slug}-800.webp"
            jpg_path = out_dir / f"{slug}.jpg"

            webp_size, webp_q, webp_dims = save_project_variant_adaptive(primary, webp_path, "WEBP", start_q=78)
            sm_size, sm_q, sm_dims = save_project_variant_adaptive(small, webp_sm_path, "WEBP", start_q=78)
            jpg_size, jpg_q, jpg_dims = save_project_variant_adaptive(primary, jpg_path, "JPEG", start_q=78)

            rel_webp = webp_path.relative_to(root_dir).as_posix()
            rel_sm = webp_sm_path.relative_to(root_dir).as_posix()
            rel_jpg = jpg_path.relative_to(root_dir).as_posix()
            rel_src = src_path.relative_to(root_dir).as_posix()

            report.append((rel_webp, f"{webp_dims[0]}x{webp_dims[1]}", webp_size, f"q={webp_q}"))
            report.append((rel_sm, f"{sm_dims[0]}x{sm_dims[1]}", sm_size, f"q={sm_q}"))
            report.append((rel_jpg, f"{jpg_dims[0]}x{jpg_dims[1]}", jpg_size, f"q={jpg_q}"))

            manifest[slug] = {
                "slug": slug,
                "sourceFile": rel_src,
                "sourceName": src_path.name,
                "imageWebp": rel_webp,
                "imageWebpSm": rel_sm,
                "imageJpg": rel_jpg,
                "width": jpg_dims[0],
                "heightPx": jpg_dims[1],
            }
        finally:
            src_img.close()

    return manifest


def _extract_source_slug(source_image: str) -> str:
    cleaned = str(source_image or "").strip().replace("\\", "/")
    if not cleaned:
        return ""
    filename = cleaned.rsplit("/", 1)[-1]
    stem = Path(filename).stem
    if not stem:
        return ""
    return slugify_stem(stem)


def sync_projects_json(projects_json_path: Path, manifest: dict[str, dict]) -> list[str]:
    """
    Update matching project entries in src/data/projects.json with optimized
    imageWebp, imageWebpSm, imageJpg, width, heightPx, and isStarterPhoto=false.
    Returns list of updated project IDs.
    """
    if not manifest or not projects_json_path.exists():
        return []

    raw = projects_json_path.read_text(encoding="utf-8")
    projects = json.loads(raw)
    if not isinstance(projects, list):
        raise ValueError(f"{projects_json_path} must contain a JSON array")

    updated_ids: list[str] = []
    changed = False

    for entry in projects:
        if not isinstance(entry, dict):
            continue
        proj_id = str(entry.get("id") or "").strip()
        src_slug = _extract_source_slug(entry.get("sourceImage", ""))

        matched = None
        if src_slug and src_slug in manifest:
            matched = manifest[src_slug]
        elif proj_id and proj_id in manifest:
            matched = manifest[proj_id]

        if not matched:
            continue

        desired = {
            "imageWebp": matched["imageWebp"],
            "imageWebpSm": matched["imageWebpSm"],
            "imageJpg": matched["imageJpg"],
            "width": matched["width"],
            "heightPx": matched["heightPx"],
            "isStarterPhoto": False,
        }
        entry_changed = False
        for key, val in desired.items():
            if entry.get(key) != val:
                entry[key] = val
                entry_changed = True

        if entry_changed:
            changed = True
            updated_ids.append(proj_id or matched["slug"])

    if changed:
        projects_json_path.write_text(
            json.dumps(projects, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    return updated_ids


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Optimize Upright Fence LLC hero/gate assets and batch-process owner gallery photos."
    )
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Repository root directory")
    parser.add_argument("--source-dir", type=Path, default=None, help="Raw owner project photo directory")
    parser.add_argument("--projects-out-dir", type=Path, default=None, help="Optimized gallery output directory")
    parser.add_argument("--projects-json", type=Path, default=None, help="Path to src/data/projects.json")
    parser.add_argument(
        "--sync-projects",
        action="store_true",
        help="Sync optimized project image paths and exact dimensions into src/data/projects.json",
    )
    parser.add_argument(
        "--skip-core",
        action="store_true",
        help="Skip regenerating core hero/gate/OG/favicon assets and process gallery photos only",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print machine-readable JSON summary to stdout",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    root_dir = args.root.resolve()
    assets_dir = root_dir / "assets"
    out_dir = assets_dir / "img"
    source_dir = (args.source_dir or (assets_dir / "source" / "projects")).resolve()
    projects_out_dir = (args.projects_out_dir or (out_dir / "projects")).resolve()
    projects_json = (args.projects_json or (root_dir / "src" / "data" / "projects.json")).resolve()

    report: list[tuple[str, str, int, str]] = []

    try:
        if not args.skip_core:
            optimize_core_assets(assets_dir, out_dir, report)

        project_manifest = optimize_project_photos(source_dir, projects_out_dir, root_dir, report)
        synced_ids: list[str] = []
        if args.sync_projects:
            synced_ids = sync_projects_json(projects_json, project_manifest)
    except Exception as exc:
        print(f"[optimize-assets] ERROR: {exc}", file=sys.stderr)
        return 1

    # Final hard verification pass on all generated WebP/JPEG outputs
    for name, dims, size, meta in report:
        if not args.json:
            print(f"[optimize-assets] {name:42s} {dims:10s} {size:7d} B ({size/1024:6.1f} KiB) [{meta}]")
        if name.endswith((".webp", ".jpg")) and size > HARD_CAP_BYTES:
            print(f"[optimize-assets] FAIL: {name} exceeds {HARD_CAP_BYTES} bytes", file=sys.stderr)
            return 1

    if args.json:
        print(
            json.dumps(
                {
                    "ok": True,
                    "generatedCount": len(report),
                    "projectPhotosProcessed": len(project_manifest),
                    "projectsSynced": synced_ids,
                    "projects": project_manifest,
                },
                indent=2,
            )
        )
    else:
        extra = f" ({len(project_manifest)} gallery photo(s)"
        if args.sync_projects:
            extra += f", {len(synced_ids)} project entry/entries synced"
        extra += ")"
        print(f"[optimize-assets] OK — generated {len(report)} assets in {out_dir}{extra}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
