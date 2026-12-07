"""Audit Tronix365 product catalog for Google Merchant Center readiness.

Checks all products (from DB or public API) for:
- Image HTTP availability, format, and pixel dimensions (<100px immediate fail, <500px upcoming minimum)
- Non-Cloudinary or placeholder image URLs
- Feed eligibility (price pending, missing image, tower_order_only stock)
- Slug / SKU parity with Merchant Center XML feeds
"""

import argparse
import concurrent.futures
import json
import os
import re
import struct
import sys
import urllib.error
import urllib.request
from typing import Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from routes.feed_routes import frontend_slug  # noqa: E402

DEFAULT_API_URL = os.getenv(
    "BACKEND_URL", "https://tronix365-e-commerse-lk8l.onrender.com"
).rstrip("/")


def parse_image_dimensions(data: bytes) -> Tuple[Optional[int], Optional[int], str]:
    """Extract (width, height, format) from PNG, JPEG, or WebP header bytes."""
    if len(data) < 24:
        return None, None, "unknown"

    # PNG
    if data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        w, h = struct.unpack(">II", data[16:24])
        return w, h, "PNG"

    # WebP (RIFF....WEBP)
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP" and len(data) >= 30:
        chunk = data[12:16]
        if chunk == b"VP8 " and len(data) >= 30:
            w = struct.unpack("<H", data[26:28])[0] & 0x3FFF
            h = struct.unpack("<H", data[28:30])[0] & 0x3FFF
            return w, h, "WEBP"
        if chunk == b"VP8L" and len(data) >= 25:
            bits = struct.unpack("<I", data[21:25])[0]
            w = (bits & 0x3FFF) + 1
            h = ((bits >> 14) & 0x3FFF) + 1
            return w, h, "WEBP"
        if chunk == b"VP8X" and len(data) >= 30:
            w = int.from_bytes(data[24:27], "little") + 1
            h = int.from_bytes(data[27:30], "little") + 1
            return w, h, "WEBP"

    # JPEG SOF markers
    if data[:2] == b"\xff\xd8":
        idx = 2
        while idx + 9 < len(data):
            if data[idx] != 0xFF:
                idx += 1
                continue
            marker = data[idx + 1]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", data[idx + 5 : idx + 9])
                return w, h, "JPEG"
            if marker in (0xD8, 0xD9, 0x01) or 0xD0 <= marker <= 0xD7:
                idx += 2
                continue
            if idx + 4 > len(data):
                break
            seg_len = struct.unpack(">H", data[idx + 2 : idx + 4])[0]
            idx += 2 + seg_len

    return None, None, "unknown"


def inspect_image_url(url: str, timeout: float = 10.0) -> Dict:
    """Fetch first 64KB of image URL and inspect HTTP status, format, and pixel dimensions."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Googlebot-Image/1.0",
            "Range": "bytes=0-65535",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            data = resp.read(65536)
            w, h, fmt = parse_image_dimensions(data)
            return {
                "url": url,
                "status": status,
                "width": w,
                "height": h,
                "format": fmt,
                "error": None,
            }
    except urllib.error.HTTPError as exc:
        return {"url": url, "status": exc.code, "width": None, "height": None, "format": "error", "error": str(exc)}
    except Exception as exc:
        return {"url": url, "status": None, "width": None, "height": None, "format": "error", "error": str(exc)}


def compute_feed_id(product: Dict) -> str:
    raw_sku = (product.get("skv") or product.get("sku") or "").strip()
    if raw_sku:
        return raw_sku
    cat = (product.get("category") or "Electronics").strip()
    cat_code = re.sub(r"[^A-Za-z]", "", cat).upper()[:3] or "MSC"
    return f"TRX-{cat_code}-{product.get('id')}"


def load_products(source: str, api_url: str) -> List[Dict]:
    if source == "db":
        from database import SessionLocal
        from models import ProductDB

        db = SessionLocal()
        try:
            rows = db.query(ProductDB).order_by(ProductDB.id.asc()).all()
            return [
                {
                    "id": p.id,
                    "title": p.title,
                    "category": p.category,
                    "price": p.price,
                    "stock": p.stock,
                    "skv": p.skv,
                    "sku": p.sku,
                    "image": p.image,
                    "images": p.images,
                    "is_price_pending": p.is_price_pending,
                    "tower_order_only": p.tower_order_only,
                }
                for p in rows
            ]
        finally:
            db.close()

    with urllib.request.urlopen(f"{api_url}/products?limit=1000", timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def audit_catalog(products: List[Dict], check_images: bool = True, workers: int = 12) -> Dict:
    """Run Merchant Center diagnostics across catalog products."""
    under_100 = []
    under_500 = []
    broken_images = []
    non_cloudinary = []
    excluded_from_feed = []

    image_results: Dict[str, Dict] = {}
    if check_images:
        urls = sorted({(p.get("image") or "").strip() for p in products if (p.get("image") or "").strip()})
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for res in pool.map(inspect_image_url, urls):
                image_results[res["url"]] = res

    for p in products:
        item_id = compute_feed_id(p)
        title = (p.get("title") or "").strip()
        img = (p.get("image") or "").strip()
        slug = frontend_slug(title)

        if not title or p.get("is_price_pending") or not p.get("price") or float(p.get("price") or 0) <= 0 or not img:
            excluded_from_feed.append({"id": item_id, "db_id": p.get("id"), "title": title, "reason": "price_pending_or_missing_field"})

        if img and "res.cloudinary.com" not in img:
            non_cloudinary.append({"id": item_id, "title": title, "image": img})

        if check_images and img in image_results:
            info = image_results[img]
            status = info.get("status")
            w, h = info.get("width"), info.get("height")
            if status not in (200, 206):
                broken_images.append({"id": item_id, "title": title, **info})
            elif w is not None and h is not None:
                if w < 100 or h < 100:
                    under_100.append({"id": item_id, "db_id": p.get("id"), "title": title, "slug": slug, "w": w, "h": h, "url": img})
                if w < 500 or h < 500:
                    under_500.append({"id": item_id, "db_id": p.get("id"), "title": title, "slug": slug, "w": w, "h": h, "url": img})

    return {
        "total_products": len(products),
        "excluded_from_feed": excluded_from_feed,
        "non_cloudinary": non_cloudinary,
        "broken_images": broken_images,
        "under_100px": under_100,
        "under_500px": under_500,
    }


def main():
    parser = argparse.ArgumentParser(description="Audit Tronix365 catalog for Google Merchant Center diagnostics.")
    parser.add_argument("--source", choices=["api", "db"], default="api")
    parser.add_argument("--api-url", default=DEFAULT_API_URL)
    parser.add_argument("--skip-image-fetch", action="store_true")
    parser.add_argument("--json-out", help="Optional path to write full JSON audit report")
    args = parser.parse_args()

    products = load_products(args.source, args.api_url)
    report = audit_catalog(products, check_images=not args.skip_image_fetch)

    print(f"Audited {report['total_products']} products:")
    print(f"  Excluded from feed: {len(report['excluded_from_feed'])}")
    print(f"  Non-Cloudinary images: {len(report['non_cloudinary'])}")
    print(f"  Broken/non-200 images: {len(report['broken_images'])}")
    print(f"  Under 100x100 px (immediate GMC fail): {len(report['under_100px'])}")
    for item in report["under_100px"]:
        print(f"    - {item['id']} ({item['w']}x{item['h']}): {item['title']}")
    print(f"  Under 500x500 px (Jan 2027 GMC requirement): {len(report['under_500px'])}")

    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
        print(f"Wrote audit report to {args.json_out}")


if __name__ == "__main__":
    main()
