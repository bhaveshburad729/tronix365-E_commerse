"""Export all Tronix365 product images organized into category folders.

Fetches all live products from the configured database (primary image + any
distinct gallery images), downloads them concurrently into merged, Windows-safe
category subdirectories, and appends any genuinely unmatched legacy local files
from ``backend/uploads`` without duplicating products already exported from DB.

Usage:
    backend\\myenv\\Scripts\\python.exe backend/scripts/export_categorized_images.py
    backend\\myenv\\Scripts\\python.exe backend/scripts/export_categorized_images.py --dry-run
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from typing import Dict, List, Optional, Set, Tuple

from PIL import Image

# Ensure backend directory is importable regardless of current working directory
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

# Force UTF-8 output on Windows consoles
if sys.platform == "win32":
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

from database import SessionLocal  # noqa: E402
from models import ProductDB  # noqa: E402

DEFAULT_OUTPUT_DIR = os.path.join(os.path.expanduser("~"), "Desktop", "tronix365_images")
DEFAULT_UPLOADS_DIR = os.path.join(BACKEND_DIR, "uploads")
DEFAULT_EXCEL_PATH = os.path.join(BACKEND_DIR, "products.xlsx")

CONTENT_TYPE_EXT = {
    "image/webp": ".webp",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/avif": ".avif",
}

VALID_IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")

# Canonical mapping for case, punctuation, singular/plural, and Excel taxonomy aliases
CATEGORY_MERGE_MAP: Dict[str, str] = {
    "555 timer": "555 Timer",
    "antenna": "Antenna",
    "antennas": "Antenna",
    "battery": "Battery",
    "batteries": "Battery",
    "battery ,cells": "Battery",
    "battery, cells": "Battery",
    "bergstrip": "Bergstrips",
    "bergstrips": "Bergstrips",
    "bldc fan / motor": "BLDC Fan - Motor",
    "bldc fan - motor": "BLDC Fan - Motor",
    "breadboard": "Breadboard",
    "breadboards": "Breadboard",
    "buzzer": "Buzzers",
    "buzzers": "Buzzers",
    "cable": "Cables",
    "cables": "Cables",
    "wires": "Cables",
    "capacitor": "Capacitors",
    "capacitors": "Capacitors",
    "cell holder": "Cell Holder",
    "cell holders": "Cell Holder",
    "connector": "Connectors",
    "connectors": "Connectors",
    "screw terminal block": "Connectors",
    "crystal oscillator": "Crystal Oscillator",
    "development board": "Development Boards",
    "development boards": "Development Boards",
    "diode": "Diodes",
    "diodes": "Diodes",
    "display": "Displays",
    "displays": "Displays",
    "seven segment led displays": "Displays",
    "esp32 modules": "ESP32 Modules",
    "esp32-c3 modules": "ESP32-C3 Modules",
    "esp32-s3 modules": "ESP32-S3 Modules",
    "esp32-wrover modules": "ESP32-WROVER Modules",
    "flat ribbon cables (frc)": "Flat Ribbon Cables (FRC)",
    "ic": "Integrated Circuits",
    "integrated circuit": "Integrated Circuits",
    "integrated circuits": "Integrated Circuits",
    "8-bit avr microcontrollers": "Integrated Circuits",
    "avr microcontrollers": "Integrated Circuits",
    "binary adders": "Integrated Circuits",
    "darlington transistor arrays": "Integrated Circuits",
    "decade counters & display drivers": "Integrated Circuits",
    "high- and low-side drivers": "Integrated Circuits",
    "multivibrators": "Integrated Circuits",
    "operational amplifiers": "Integrated Circuits",
    "phototransistor optocouplers": "Integrated Circuits",
    "pic microcontrollers": "Integrated Circuits",
    "quad op-amps": "Integrated Circuits",
    "voltage comparators": "Integrated Circuits",
    "keypad": "Keypad",
    "keypads": "Keypad",
    "kits": "Kits",
    "led": "LED",
    "leds": "LED",
    "miscellaneous": "Miscellaneous",
    "misc": "Miscellaneous",
    "module": "Modules",
    "modules": "Modules",
    "temperature measurement modules": "Modules",
    "mosfet": "MOSFET",
    "mosfets": "MOSFET",
    "motor driver": "Motor Driver",
    "motor drivers": "Motor Driver",
    "motor": "Motors",
    "motors": "Motors",
    "other": "Other",
    "bulb holders & sockets": "Other",
    "power supply": "Other",
    "potentiometer": "Potentiometer",
    "potentiometers": "Potentiometer",
    "programmer": "Programmer",
    "programmers": "Programmer",
    "pump": "Pump",
    "pumps": "Pump",
    "relay": "Relays",
    "relays": "Relays",
    "resistor": "Resistors",
    "resistors": "Resistors",
    "sensor": "Sensors",
    "sensors": "Sensors",
    "servo motor": "Servo Motors",
    "servo motors": "Servo Motors",
    "shift register": "Shift Registers",
    "shift registers": "Shift Registers",
    "hift registers": "Shift Registers",
    "sleeve": "Sleeves",
    "sleeves": "Sleeves",
    "smd capacitor": "SMD Capacitors",
    "smd capacitors": "SMD Capacitors",
    "smd resistor": "SMD Resistors",
    "smd resistors": "SMD Resistors",
    "socket": "Sockets",
    "sockets": "Sockets",
    "switch": "Switches",
    "switches": "Switches",
    "tft display": "TFT Display",
    "tft displays": "TFT Display",
    "transistor": "Transistors",
    "transistors": "Transistors",
    "wheel": "Wheels",
    "wheels": "Wheels",
    "zero pcb": "Zero PCB",
    "pcb prototype board": "Zero PCB",
}


def sanitize_windows_component(name: str, max_len: int = 130) -> str:
    """Convert arbitrary text into a clean, Windows-safe file or folder name."""
    cleaned = html.unescape(name or "").strip()
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = re.sub(r"-{2,}", "-", cleaned)
    cleaned = cleaned.strip(" .-")
    if not cleaned:
        return "Unnamed"
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip(" .-")
    return cleaned


def normalize_category(raw_category: Optional[str]) -> str:
    """Merge near-duplicate category spellings and sanitize for Windows folders."""
    text = html.unescape(raw_category or "").strip()
    key = re.sub(r"\s+", " ", text).rstrip(".").strip().lower()
    if key in CATEGORY_MERGE_MAP:
        return CATEGORY_MERGE_MAP[key]
    if not key:
        return "Uncategorized"
    return sanitize_windows_component(text.rstrip("."), max_len=80)


def infer_category_from_filename(filename: str) -> str:
    """Fallback category inference for legacy uploads absent from DB and Excel."""
    low = filename.lower()
    if "power-jack" in low or "power jack" in low or "socket" in low:
        return "Sockets"
    if "relay" in low:
        return "Relays"
    if "driver" in low:
        return "Motor Driver"
    if "motor" in low:
        return "Motors"
    if "sensor" in low or "accelerometer" in low:
        return "Sensors"
    if any(k in low for k in ("cd4017", "lm2576", "atmega", "uln2803", "sn74")):
        return "Integrated Circuits"
    if "hi-link" in low or "hlk-" in low:
        return "Other"
    if "module" in low or "power supply" in low:
        return "Modules"
    return "Miscellaneous"


def load_excel_catalog(
    excel_path: str,
) -> Tuple[Dict[str, Tuple[str, str]], Dict[str, Tuple[str, str]]]:
    """Load title/category lookups keyed by image stem and lowercase title."""
    by_img: Dict[str, Tuple[str, str]] = {}
    by_title: Dict[str, Tuple[str, str]] = {}
    if not os.path.isfile(excel_path):
        return by_img, by_title

    import openpyxl

    wb = openpyxl.load_workbook(excel_path, data_only=True)
    for sheet in wb.worksheets:
        rows_iter = sheet.iter_rows(values_only=True)
        try:
            header_row = next(rows_iter)
        except StopIteration:
            continue
        headers = [str(c).strip().lower() if c is not None else "" for c in header_row]
        for row in rows_iter:
            record = dict(zip(headers, row))
            title = str(record.get("title") or "").strip()
            if not title or title.lower() == "title":
                continue
            cat = str(record.get("category") or "").strip()
            img = str(record.get("image") or "").strip()
            by_title[title.lower()] = (title, cat)
            if img:
                stem = os.path.splitext(os.path.basename(img))[0].strip().lower()
                if stem:
                    by_img[stem] = (title, cat)
    return by_img, by_title


def normalize_match_text(text: str) -> str:
    """Normalize title/filename tokens for resistor, capacitor, and IC equivalence."""
    s = html.unescape(text or "").lower()
    s = s.replace("1\\4w", " ").replace("1/4w", " ").replace("1/4 w", " ")
    s = re.sub(r"(\d+(?:\.\d+)?)\s*k\s*ohms?\b", r"\1k", s)
    s = re.sub(r"(\d+(?:\.\d+)?)\s*m\s*ohms?\b", r"\1m", s)
    s = re.sub(r"(\d+(?:\.\d+)?)\s*e\b", r"\1 ohm", s)
    s = re.sub(r"([0-9])([a-z])", r"\1 \2", s)
    s = re.sub(r"\b(ohms?|capacitor|cap|resistor|resister|ceramic|ic|board|module)\b", " ", s)
    s = re.sub(r"[^a-z0-9.]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def extract_part_fingerprint(text: str) -> Tuple[str, Set[str]]:
    """Extract normalized compact string plus critical numeric/color differentiators."""
    norm = normalize_match_text(text)
    tokens = set(norm.split())
    return norm, tokens


def compute_dhash(image_path: str, hash_size: int = 8) -> Optional[int]:
    """Compute a 64-bit difference hash (dHash) for visual duplicate detection."""
    try:
        with Image.open(image_path) as img:
            gray = img.convert("L").resize(
                (hash_size + 1, hash_size), Image.Resampling.LANCZOS
            )
            if hasattr(gray, "get_flattened_data"):
                pixels = list(gray.get_flattened_data())
            else:
                pixels = list(gray.getdata())
        bits = 0
        for row in range(hash_size):
            row_start = row * (hash_size + 1)
            for col in range(hash_size):
                bits = (bits << 1) | (1 if pixels[row_start + col] > pixels[row_start + col + 1] else 0)
        return bits
    except Exception:
        return None


def hamming_distance(h1: int, h2: int) -> int:
    """Return bit-level Hamming distance between two integer hashes."""
    return (h1 ^ h2).bit_count()


def reserve_unique_path(directory: str, base_name: str, ext: str, used_paths: Set[str]) -> str:
    """Return a non-colliding case-insensitive Windows file path in ``directory``."""
    candidate = os.path.join(directory, f"{base_name}{ext}")
    if candidate.lower() not in used_paths and not os.path.exists(candidate):
        used_paths.add(candidate.lower())
        return candidate

    idx = 2
    while True:
        alt = os.path.join(directory, f"{base_name} ({idx}){ext}")
        if alt.lower() not in used_paths and not os.path.exists(alt):
            used_paths.add(alt.lower())
            return alt
        idx += 1


def infer_extension(url: str, content_type: Optional[str] = None) -> str:
    """Infer a valid image extension from URL path or HTTP Content-Type."""
    path_ext = os.path.splitext(url.split("?")[0])[1].lower()
    if path_ext in VALID_IMAGE_EXTS:
        return ".jpg" if path_ext == ".jpeg" else path_ext
    if content_type:
        mime = content_type.split(";")[0].strip().lower()
        if mime in CONTENT_TYPE_EXT:
            return CONTENT_TYPE_EXT[mime]
    return ".jpg"


def download_to_file(job: Dict) -> Dict:
    """Download one image URL, validate via Pillow, and persist atomically."""
    url = job["url"]
    dest_path = job["dest_path"]
    tmp_path = f"{dest_path}.tmp"

    for attempt in range(1, 4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Tronix365-Exporter/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read()
                ext = infer_extension(url, resp.headers.get("Content-Type"))
            if not data:
                raise ValueError("Empty response body")

            final_path = os.path.splitext(dest_path)[0] + ext
            tmp_final = f"{final_path}.tmp"
            with open(tmp_final, "wb") as f:
                f.write(data)
            with Image.open(tmp_final) as img:
                img.verify()
            os.replace(tmp_final, final_path)
            return {**job, "final_path": final_path, "ok": True, "error": None}
        except Exception as exc:
            for candidate in (tmp_path, f"{os.path.splitext(dest_path)[0]}.tmp"):
                if os.path.exists(candidate):
                    try:
                        os.remove(candidate)
                    except OSError:
                        pass
            if attempt == 3:
                return {**job, "final_path": None, "ok": False, "error": str(exc)}
    return {**job, "final_path": None, "ok": False, "error": "Unknown error"}


def collect_db_jobs(output_dir: str) -> Tuple[List[Dict], List[ProductDB], Set[str]]:
    """Build download jobs for all products (primary + distinct gallery images) in DB."""
    db = SessionLocal()
    try:
        products = db.query(ProductDB).order_by(ProductDB.category.asc(), ProductDB.id.asc()).all()
    finally:
        db.close()

    used_paths: Set[str] = set()
    jobs: List[Dict] = []

    for prod in products:
        cat_folder = normalize_category(prod.category)
        cat_dir = os.path.join(output_dir, cat_folder)
        base_title = sanitize_windows_component(prod.title or f"Product-{prod.id}")

        urls: List[str] = []
        if prod.image and str(prod.image).strip():
            urls.append(str(prod.image).strip())
        for g_url in prod.images or []:
            g_clean = str(g_url or "").strip()
            if g_clean and g_clean not in urls:
                urls.append(g_clean)

        for idx, url in enumerate(urls, start=1):
            ext = infer_extension(url)
            stem = base_title if idx == 1 else f"{base_title} (view {idx})"
            dest_path = reserve_unique_path(cat_dir, stem, ext, used_paths)
            jobs.append(
                {
                    "product_id": prod.id,
                    "title": prod.title,
                    "category": cat_folder,
                    "url": url,
                    "dest_path": dest_path,
                }
            )

    return jobs, products, used_paths


def is_local_file_matched_to_db(
    filename: str,
    local_path: str,
    db_fingerprints: List[Tuple[ProductDB, Set[str], Set[str], Set[str]]],
    db_norms: Dict[str, ProductDB],
    excel_by_img: Dict[str, Tuple[str, str]],
    excel_by_title: Dict[str, Tuple[str, str]],
    db_hashes_by_cat: Dict[str, List[int]],
    all_db_hashes: List[int],
    resolved_cat: str,
) -> Optional[str]:
    """Return match reason if ``filename`` is already covered by a DB product, else None."""
    stem = os.path.splitext(filename)[0]
    stem_clean = os.path.splitext(stem)[0] if stem.lower().endswith(VALID_IMAGE_EXTS) else stem

    norm_file, file_tokens = extract_part_fingerprint(stem_clean)
    if norm_file in db_norms:
        return f"normalized-title:{db_norms[norm_file].title}"

    # Check via Excel mapping
    excel_info = excel_by_img.get(stem.lower()) or excel_by_img.get(stem_clean.lower()) or excel_by_title.get(stem_clean.lower())
    if excel_info:
        norm_excel, _ = extract_part_fingerprint(excel_info[0])
        if norm_excel in db_norms:
            return f"excel-title:{db_norms[norm_excel].title}"

    # Strict token equivalence (requires numeric/color tokens to match exactly)
    numeric_file = {t for t in file_tokens if any(ch.isdigit() for ch in t)}
    color_tokens = {"red", "blue", "green", "yellow", "black", "white"}
    colors_file = file_tokens & color_tokens

    for prod, db_tokens, numeric_db, colors_db in db_fingerprints:
        if not file_tokens or not db_tokens:
            continue
        if colors_file and colors_db and colors_file != colors_db:
            continue
        if file_tokens == db_tokens:
            return f"token-exact:{prod.title}"
        # Handle short IC/part filenames like ATMEGA8A (8P) -> ATmega8A-PU, ULN2803 -> ULN2803APG
        if len(file_tokens) <= 2 and numeric_file and numeric_file.issubset(numeric_db):
            lead_tok = max(file_tokens, key=len)
            if len(lead_tok) >= 5 and any(dt.startswith(lead_tok) for dt in db_tokens):
                return f"part-prefix:{prod.title}"

    # Visual hash check against downloaded DB images (same category <= 5, global <= 3)
    local_hash = compute_dhash(local_path)
    if local_hash is not None:
        for db_hash in db_hashes_by_cat.get(resolved_cat, []):
            if hamming_distance(local_hash, db_hash) <= 5:
                return f"visual-dhash-cat:{resolved_cat}"
        for db_hash in all_db_hashes:
            if hamming_distance(local_hash, db_hash) <= 3:
                return "visual-dhash-global"

    return None


def export_all(
    output_dir: str,
    uploads_dir: str,
    excel_path: str,
    workers: int = 12,
    clean: bool = False,
    dry_run: bool = False,
) -> None:
    """Download DB product images and organize extra local uploads into category folders."""
    jobs, db_products, used_paths = collect_db_jobs(output_dir)
    excel_by_img, excel_by_title = load_excel_catalog(excel_path)

    print(f"Target folder: {output_dir}")
    print(f"DB products: {len(db_products)} | DB image download jobs: {len(jobs)}")

    if clean and os.path.exists(output_dir) and not dry_run:
        shutil.rmtree(output_dir)

    if not dry_run:
        os.makedirs(output_dir, exist_ok=True)
        for job in jobs:
            os.makedirs(os.path.dirname(job["dest_path"]), exist_ok=True)

    db_hashes_by_cat: Dict[str, List[int]] = {}
    all_db_hashes: List[int] = []
    failed_downloads: List[Dict] = []
    downloaded_count = 0

    if not dry_run:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for res in pool.map(download_to_file, jobs):
                if res["ok"] and res["final_path"]:
                    downloaded_count += 1
                    h = compute_dhash(res["final_path"])
                    if h is not None:
                        db_hashes_by_cat.setdefault(res["category"], []).append(h)
                        all_db_hashes.append(h)
                else:
                    failed_downloads.append(res)
        print(f"Downloaded DB images: {downloaded_count}/{len(jobs)} (failed: {len(failed_downloads)})")
        for fail in failed_downloads:
            print(f"  FAILED: [{fail['category']}] {fail['title']} -> {fail['url']} ({fail['error']})")

    # Precompute DB normalized titles & token fingerprints for local upload deduplication
    db_norms: Dict[str, ProductDB] = {}
    db_fingerprints: List[Tuple[ProductDB, Set[str], Set[str], Set[str]]] = []
    color_tokens = {"red", "blue", "green", "yellow", "black", "white"}
    for prod in db_products:
        norm_p, db_tokens = extract_part_fingerprint(prod.title or "")
        if norm_p and norm_p not in db_norms:
            db_norms[norm_p] = prod
        numeric_db = {t for t in db_tokens if any(ch.isdigit() for ch in t)}
        colors_db = db_tokens & color_tokens
        db_fingerprints.append((prod, db_tokens, numeric_db, colors_db))

    extra_copied = 0
    skipped_matched = 0
    extra_items: List[Tuple[str, str, str]] = []

    if os.path.isdir(uploads_dir):
        for fname in sorted(os.listdir(uploads_dir)):
            local_path = os.path.join(uploads_dir, fname)
            if not os.path.isfile(local_path):
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext not in VALID_IMAGE_EXTS:
                continue

            stem = os.path.splitext(fname)[0]
            stem_clean = os.path.splitext(stem)[0] if stem.lower().endswith(VALID_IMAGE_EXTS) else stem
            excel_info = (
                excel_by_img.get(stem.lower())
                or excel_by_img.get(stem_clean.lower())
                or excel_by_title.get(stem_clean.lower())
            )
            raw_cat = excel_info[1] if (excel_info and excel_info[1]) else infer_category_from_filename(stem_clean)
            if "dc-power-jack" in stem_clean.lower():
                raw_cat = "Sockets"
            resolved_cat = normalize_category(raw_cat)

            match_reason = is_local_file_matched_to_db(
                filename=fname,
                local_path=local_path,
                db_fingerprints=db_fingerprints,
                db_norms=db_norms,
                excel_by_img=excel_by_img,
                excel_by_title=excel_by_title,
                db_hashes_by_cat=db_hashes_by_cat,
                all_db_hashes=all_db_hashes,
                resolved_cat=resolved_cat,
            )
            if match_reason:
                skipped_matched += 1
                continue

            cat_dir = os.path.join(output_dir, resolved_cat)
            clean_stem = sanitize_windows_component(stem_clean)
            clean_ext = ".jpg" if ext == ".jpeg" else ext
            dest_path = reserve_unique_path(cat_dir, clean_stem, clean_ext, used_paths)
            extra_items.append((resolved_cat, fname, dest_path))

            if not dry_run:
                os.makedirs(cat_dir, exist_ok=True)
                shutil.copy2(local_path, dest_path)
            extra_copied += 1

    print(f"Local uploads skipped (already in DB): {skipped_matched}")
    print(f"Extra unmatched local uploads included: {extra_copied}")
    if dry_run:
        by_cat: Dict[str, int] = {}
        for job in jobs:
            by_cat[job["category"]] = by_cat.get(job["category"], 0) + 1
        for cat, _, _ in extra_items:
            by_cat[cat] = by_cat.get(cat, 0) + 1
        print(f"\nDry-run category breakdown ({len(by_cat)} folders):")
        for cat in sorted(by_cat, key=str.lower):
            print(f"  {cat}: {by_cat[cat]}")
        print(f"\nAll extra unmatched local uploads ({len(extra_items)}):")
        for cat, fname, _ in extra_items:
            print(f"  [{cat}] {fname}")
    else:
        cat_dirs = sorted(
            d for d in os.listdir(output_dir) if os.path.isdir(os.path.join(output_dir, d))
        )
        total_files = sum(
            len([f for f in os.listdir(os.path.join(output_dir, d)) if os.path.isfile(os.path.join(output_dir, d, f))])
            for d in cat_dirs
        )
        print(f"\nExport complete: {len(cat_dirs)} category folders, {total_files} total images in {output_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export categorized Tronix365 product images.")
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--uploads-dir", default=DEFAULT_UPLOADS_DIR)
    parser.add_argument("--excel-path", default=DEFAULT_EXCEL_PATH)
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--clean", action="store_true", help="Remove existing output-dir before exporting")
    parser.add_argument("--dry-run", action="store_true", help="Preview folders and counts without writing files")
    args = parser.parse_args()

    export_all(
        output_dir=args.output_dir,
        uploads_dir=args.uploads_dir,
        excel_path=args.excel_path,
        workers=args.workers,
        clean=args.clean,
        dry_run=args.dry_run,
    )


if __name__ == "__main__":
    main()
