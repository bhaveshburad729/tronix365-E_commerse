"""Unit tests for categorized image export helpers and deduplication logic."""

import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.export_categorized_images import (  # noqa: E402
    compute_dhash,
    hamming_distance,
    infer_category_from_filename,
    infer_extension,
    normalize_category,
    normalize_match_text,
    reserve_unique_path,
    sanitize_windows_component,
)


def test_normalize_category_merges_variants():
    assert normalize_category("RESISTORS") == "Resistors"
    assert normalize_category("Resistors") == "Resistors"
    assert normalize_category("module") == "Modules"
    assert normalize_category("Module") == "Modules"
    assert normalize_category("Modules") == "Modules"
    assert normalize_category("Switch") == "Switches"
    assert normalize_category("Switches") == "Switches"
    assert normalize_category("Connector") == "Connectors"
    assert normalize_category("Connectors") == "Connectors"
    assert normalize_category("Bergstrip") == "Bergstrips"
    assert normalize_category("Bergstrips") == "Bergstrips"
    assert normalize_category("ESP32 Modules.") == "ESP32 Modules"
    assert normalize_category("BLDC FAN / MOTOR") == "BLDC Fan - Motor"
    assert normalize_category("hift Registers.") == "Shift Registers"
    assert normalize_category(None) == "Uncategorized"


def test_sanitize_windows_component():
    assert sanitize_windows_component("0 Ohms Resistor 1\\4W") == "0 Ohms Resistor 1-4W"
    assert (
        sanitize_windows_component("0.28″ Digital Voltmeter &amp; Shunt.")
        == "0.28″ Digital Voltmeter & Shunt"
    )
    assert sanitize_windows_component('a<b>c:d"e/f\\g|h?i*j') == "a-b-c-d-e-f-g-h-i-j"
    assert sanitize_windows_component("   ") == "Unnamed"


def test_normalize_match_text():
    assert normalize_match_text("0 ohms resistor") == normalize_match_text(
        "0 Ohms Resistor 1\\4W"
    )
    assert normalize_match_text("1.8Kohm resistor") == normalize_match_text(
        "1.8K Resistor 1/4W"
    )
    assert normalize_match_text("1000UF 50V CAP") != normalize_match_text(
        "1000UF 16V CAP"
    )


def test_reserve_unique_path_avoids_case_collisions(tmp_path):
    used = set()
    first = reserve_unique_path(str(tmp_path), "Resistor", ".jpg", used)
    second = reserve_unique_path(str(tmp_path), "resistor", ".jpg", used)
    assert first.endswith("Resistor.jpg")
    assert second.endswith("resistor (2).jpg")


def test_infer_extension_and_category():
    assert infer_extension("https://res.cloudinary.com/demo/image/upload/a.webp") == ".webp"
    assert infer_extension("https://res.cloudinary.com/demo/image/upload/a.jpeg") == ".jpg"
    assert infer_extension("https://example.com/file", "image/png; charset=utf-8") == ".png"
    assert infer_category_from_filename("Hi-Link HLK-5M05 Power Supply") == "Other"
    assert infer_category_from_filename("DC-Power-Jack") == "Sockets"


def test_dhash_identical_for_reencoded_image(tmp_path):
    img = Image.new("RGB", (64, 64))
    for x in range(64):
        for y in range(64):
            img.putpixel((x, y), (x * 4, y * 4, (x + y) * 2))
    jpg_path = tmp_path / "sample.jpg"
    webp_path = tmp_path / "sample.webp"
    img.save(jpg_path, format="JPEG", quality=95)
    img.save(webp_path, format="WEBP", quality=90)

    h1 = compute_dhash(str(jpg_path))
    h2 = compute_dhash(str(webp_path))
    assert h1 is not None and h2 is not None
    assert hamming_distance(h1, h2) <= 2
