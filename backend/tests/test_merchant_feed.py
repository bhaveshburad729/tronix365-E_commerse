"""Unit tests for Google Merchant Center XML product feed and slug resolution."""

import os
import struct
import sys
import xml.etree.ElementTree as ET
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from fastapi_cache import FastAPICache
from fastapi_cache.backends.inmemory import InMemoryBackend
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import Base, get_db  # noqa: E402
from main import app  # noqa: E402
from models import ProductDB  # noqa: E402
from routes import feed_routes  # noqa: E402
from routes.feed_routes import (  # noqa: E402
    build_local_inventory_feed_xml,
    build_merchant_feed_xml,
    frontend_slug,
)
from scripts.audit_merchant_catalog import parse_image_dimensions  # noqa: E402

G_NS = "{http://base.google.com/ns/1.0}"


@pytest.fixture()
def isolated_client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    FastAPICache.init(InMemoryBackend(), prefix="fastapi-cache-test")

    db = TestingSessionLocal()
    try:
        db.add_all(
            [
                ProductDB(
                    id=460,
                    title="ESP32-WROOM-32D-N4",
                    description="Espressif ESP32-WROOM-32D-N4 WiFi and BLE module with 4MB flash.",
                    price=290.0,
                    category="ESP32 Modules.",
                    image="https://res.cloudinary.com/demo/image/upload/esp32.webp",
                    images=[],
                    skv="TRONIX-N002",
                    stock=15,
                    is_price_pending=False,
                    tower_order_only=False,
                ),
                ProductDB(
                    id=202,
                    title="8Ω , 0.5W SPEAKER ",
                    description="Compact 8 ohm 0.5 watt speaker for audio electronics projects.",
                    price=25.0,
                    category="Audio",
                    image="http://res.cloudinary.com/demo/image/upload/speaker.webp",
                    images=[],
                    skv="TRONIX-119",
                    stock=10,
                    is_price_pending=False,
                    tower_order_only=False,
                ),
                ProductDB(
                    id=579,
                    title="10uF 25V Capacitor -0805 SMD Package",
                    description="Surface-mount 10uF 25V 0805 ceramic capacitor for PCB prototyping.",
                    price=5.0,
                    category="SMD CAPACITORS",
                    image="https://res.cloudinary.com/demo/image/upload/cap.webp",
                    images=[],
                    skv=None,
                    sku=None,
                    stock=50,
                    is_price_pending=False,
                    tower_order_only=True,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)


def test_frontend_slug_preserves_decimal_dashes_and_strips_unicode_symbols():
    assert frontend_slug("0.96 Inch I2C/IIC OLED Display") == "0-96-inch-i2ciic-oled-display"
    assert frontend_slug("4.7K Ohm Resistor & Kit") == "4-7k-ohm-resistor-kit"
    assert frontend_slug("8Ω , 0.5W SPEAKER ") == "8-0-5w-speaker"
    assert frontend_slug("10kΩ (1002) 1% SMD Resistor – 0805") == "10k-1002-1-smd-resistor-0805"
    assert frontend_slug("47µF 25V SMD Electrolytic Capacitor") == "47f-25v-smd-electrolytic-capacitor"


def test_build_merchant_feed_xml_filters_and_formats_products():
    products = [
        SimpleNamespace(
            id=1,
            title="0.96 Inch OLED Display",
            description="Crisp white 128x64 I2C OLED display module for Arduino and ESP32.",
            price=185.0,
            category="Displays",
            image="https://res.cloudinary.com/demo/image/upload/oled.webp",
            images=[
                "https://res.cloudinary.com/demo/image/upload/oled.webp",
                "https://res.cloudinary.com/demo/image/upload/oled_back.webp",
            ],
            skv="TRX-OLED-096",
            sku=None,
            stock=12,
            is_price_pending=False,
            tower_order_only=False,
        ),
        SimpleNamespace(
            id=2,
            title="Pending Price Item",
            description="Should be excluded because price is pending.",
            price=100.0,
            category="Sensors",
            image="https://res.cloudinary.com/demo/image/upload/sensor.webp",
            images=[],
            skv="TRX-PEND",
            sku=None,
            stock=5,
            is_price_pending=True,
            tower_order_only=False,
        ),
        SimpleNamespace(
            id=3,
            title="Placeholder Image Item",
            description="Should be excluded because image is a placeholder.",
            price=50.0,
            category="Sensors",
            image="https://placehold.co/400x400",
            images=[],
            skv="TRX-PLACEHOLDER",
            sku=None,
            stock=5,
            is_price_pending=False,
            tower_order_only=False,
        ),
        SimpleNamespace(
            id=4,
            title="Out Of Stock Sensor",
            description="",
            price=99.5,
            category="Sensors",
            image="/uploads/sensor.webp",
            images=[],
            skv=None,
            sku=None,
            stock=0,
            is_price_pending=False,
            tower_order_only=False,
        ),
    ]

    xml_output = build_merchant_feed_xml(
        products,
        frontend_url="https://www.tronix365.in/e-commerse",
        backend_url="https://api.tronix365.in",
    )

    root = ET.fromstring(xml_output)
    items = root.findall("./channel/item")
    assert len(items) == 2

    first = items[0]
    assert first.findtext(f"{G_NS}id") == "TRX-OLED-096"
    assert first.findtext(f"{G_NS}link") == (
        "https://www.tronix365.in/e-commerse/product/0-96-inch-oled-display"
    )
    assert first.findtext(f"{G_NS}price") == "185.00 INR"
    assert first.findtext(f"{G_NS}availability") == "in_stock"
    assert first.findtext(f"{G_NS}identifier_exists") == "no"
    assert (
        first.findtext(f"{G_NS}additional_image_link")
        == "https://res.cloudinary.com/demo/image/upload/oled_back.webp"
    )

    second = items[1]
    assert second.findtext(f"{G_NS}id") == "TRX-SEN-4"
    assert second.findtext(f"{G_NS}image_link") == "https://api.tronix365.in/uploads/sensor.webp"
    assert second.findtext(f"{G_NS}availability") == "out_of_stock"


def test_feed_endpoint_returns_valid_xml(isolated_client, monkeypatch):
    monkeypatch.setattr(
        feed_routes, "FRONTEND_BASE_URL", "https://www.tronix365.in/e-commerse"
    )
    res = isolated_client.get("/feed/google-merchant.xml")
    assert res.status_code == 200
    assert "application/xml" in res.headers["content-type"]
    root = ET.fromstring(res.text)
    assert root.tag == "rss"
    assert root.find("./channel/title") is not None

    items = root.findall("./channel/item")
    assert len(items) == 3

    speaker = next(item for item in items if item.findtext(f"{G_NS}id") == "TRONIX-119")
    assert speaker.findtext(f"{G_NS}link") == (
        "https://www.tronix365.in/e-commerse/product/8-0-5w-speaker"
    )
    assert speaker.findtext(f"{G_NS}image_link") == (
        "https://res.cloudinary.com/demo/image/upload/speaker.webp"
    )

    cap = next(item for item in items if item.findtext(f"{G_NS}id") == "TRX-SMD-579")
    assert cap.findtext(f"{G_NS}availability") == "out_of_stock"


def test_build_local_inventory_feed_xml_matches_primary_ids():
    products = [
        SimpleNamespace(
            id=1,
            title="0.96 Inch OLED Display",
            description="OLED display",
            price=185.0,
            category="Displays",
            image="https://res.cloudinary.com/demo/image/upload/oled.webp",
            images=[],
            skv="TRX-OLED-096",
            sku=None,
            stock=7,
            is_price_pending=False,
            tower_order_only=False,
        ),
        SimpleNamespace(
            id=2,
            title="Out Of Stock Sensor",
            description="Sensor",
            price=99.0,
            category="Sensors",
            image="https://res.cloudinary.com/demo/image/upload/sensor.webp",
            images=[],
            skv=None,
            sku=None,
            stock=0,
            is_price_pending=False,
            tower_order_only=False,
        ),
    ]

    xml_output = build_local_inventory_feed_xml(products, store_code="TRONIX365-PUNE")
    root = ET.fromstring(xml_output)
    items = root.findall("./channel/item")
    assert len(items) == 2

    assert items[0].findtext(f"{G_NS}store_code") == "TRONIX365-PUNE"
    assert items[0].findtext(f"{G_NS}id") == "TRX-OLED-096"
    assert items[0].findtext(f"{G_NS}quantity") == "7"
    assert items[0].findtext(f"{G_NS}availability") == "in_stock"
    assert items[0].findtext(f"{G_NS}price") == "185.00 INR"

    assert items[1].findtext(f"{G_NS}id") == "TRX-SEN-2"
    assert items[1].findtext(f"{G_NS}quantity") == "0"
    assert items[1].findtext(f"{G_NS}availability") == "out_of_stock"


def test_local_inventory_endpoint_requires_store_code_and_returns_xml(isolated_client, monkeypatch):
    monkeypatch.delenv("GOOGLE_MERCHANT_STORE_CODE", raising=False)

    missing_res = isolated_client.get("/feed/google-local-inventory.xml")
    assert missing_res.status_code == 400

    ok_res = isolated_client.get("/feed/google-local-inventory.xml?store_code=PUNE01")
    assert ok_res.status_code == 200
    assert "application/xml" in ok_res.headers["content-type"]
    root = ET.fromstring(ok_res.text)
    assert root.tag == "rss"
    items = root.findall("./channel/item")
    assert len(items) == 3
    cap = next(item for item in items if item.findtext(f"{G_NS}id") == "TRX-SMD-579")
    assert cap.findtext(f"{G_NS}quantity") == "0"
    assert cap.findtext(f"{G_NS}availability") == "out_of_stock"


def test_legacy_and_unicode_slug_resolution(isolated_client):
    res_legacy = isolated_client.get(
        "/products/slug/original-esp32-wroom-32d-n4-module-4mb-flash-wifi-ble-espressif"
    )
    assert res_legacy.status_code == 200
    assert res_legacy.json()["id"] == 460
    assert res_legacy.json()["skv"] == "TRONIX-N002"

    res_unicode = isolated_client.get("/products/slug/8%CF%89-0-5w-speaker")
    assert res_unicode.status_code == 200
    assert res_unicode.json()["id"] == 202


def test_parse_image_dimensions_png_header():
    # Minimal PNG header with IHDR chunk (219x76)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + struct.pack(">I", 13)
        + b"IHDR"
        + struct.pack(">II", 219, 76)
        + b"\x08\x06\x00\x00\x00"
    )
    w, h, fmt = parse_image_dimensions(png_bytes)
    assert (w, h, fmt) == (219, 76, "PNG")
