import html
import json
import os
import re
import sys
import urllib.request
from sqlalchemy.orm import Session
from dotenv import load_dotenv

# Ensure console output handles UTF-8 characters nicely on Windows
try:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
except AttributeError:
    pass

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from database import SessionLocal
from models import ProductDB

# Load .env
dotenv_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
load_dotenv(dotenv_path=dotenv_path)


def make_slug(title: str) -> str:
    """Match frontend src/utils/slugify.js canonical slug generation."""
    if not title:
        return ""
    t = html.unescape(str(title)).lower().strip()
    t = re.sub(r"&amp;", "", t, flags=re.IGNORECASE)
    t = re.sub(r"&", "", t)
    t = t.replace(".", "-")
    t = t.replace("_", "-")
    t = re.sub(r"\s+", "-", t)
    t = re.sub(r"[^\w\-]+", "", t, flags=re.ASCII)
    t = re.sub(r"\-\-+", "-", t)
    return t.strip("-")


def serialize_product(p) -> dict:
    get = p.get if isinstance(p, dict) else lambda k, d=None: getattr(p, k, d)
    title = get("title") or ""
    return {
        "id": get("id"),
        "slug": make_slug(title),
        "title": title,
        "description": get("description") or "",
        "price": get("price") or 0.0,
        "category": get("category") or "",
        "image": get("image") or "",
        "images": get("images") if isinstance(get("images"), list) else [],
        "skv": get("skv") or "",
        "sku": get("sku") or "",
        "stock": get("stock") if get("stock") is not None else 0,
        "is_price_pending": bool(get("is_price_pending", False)),
        "tower_order_only": bool(get("tower_order_only", False)),
    }


def main():
    products = []
    db: Session = SessionLocal()
    try:
        products = db.query(ProductDB).order_by(ProductDB.id.asc()).all()
    except Exception:
        products = []
    finally:
        db.close()

    if not products:
        api_url = os.getenv("BACKEND_URL", "https://tronix365-e-commerse-lk8l.onrender.com").rstrip("/")
        with urllib.request.urlopen(f"{api_url}/products?limit=1000", timeout=20) as resp:
            products = json.loads(resp.read().decode("utf-8"))

    data = [serialize_product(p) for p in products]

    # Write to public/products_metadata.json
    output_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "public",
        "products_metadata.json",
    )
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Successfully exported {len(data)} products to {output_path}")


if __name__ == "__main__":
    main()
