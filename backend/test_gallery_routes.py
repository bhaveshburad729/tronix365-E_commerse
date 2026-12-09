import io
import os
import sys

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth import create_access_token, get_password_hash
from database import Base, get_db
from main import app
from models import (
    GallerySessionDB,
    GallerySubmissionDB,
    ProductDB,
    UploadedMediaDB,
    UserDB,
)
from routes import upload_routes
from routes.upload_routes import UPLOAD_DIR
from utils import process_image

SQLALCHEMY_DATABASE_URL = "sqlite:///./test_gallery.db"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(scope="module")
def client():
    prev_overrides = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides = prev_overrides


@pytest.fixture(scope="module", autouse=True)
def setup_gallery_test_db(monkeypatch_module):
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    users = [
        UserDB(
            email="gallery_user@tronix365.in",
            hashed_password=get_password_hash("UserPass123!"),
            full_name="Aarav Maker",
            role="user",
            is_active=True,
        ),
        UserDB(
            email="gallery_author@tronix365.in",
            hashed_password=get_password_hash("AuthorPass123!"),
            full_name="Meera Writer",
            role="blog_author",
            is_active=True,
        ),
        UserDB(
            email="gallery_admin@tronix365.in",
            hashed_password=get_password_hash("AdminPass123!"),
            full_name="Tronix Admin",
            role="admin",
            is_active=True,
        ),
    ]
    products = [
        ProductDB(
            id=101,
            title="ESP32 DevKit V1 (38 Pin)",
            description="Dual core Wi-Fi + Bluetooth microcontroller board",
            price=399.0,
            category="Microcontrollers",
            image="https://cdn.example.com/esp32.webp",
            stock=25,
        ),
        ProductDB(
            id=102,
            title="HC-SR04 Ultrasonic Sensor",
            description="Distance measuring sonar module",
            price=85.0,
            category="Sensors",
            image=None,
            images=["https://cdn.example.com/hcsr04.webp"],
            stock=50,
        ),
    ]
    db.add_all(users + products)
    db.commit()
    db.close()

    # Keep all image uploads local and deterministic during tests
    monkeypatch_module.setattr(
        upload_routes, "upload_to_cloudinary", lambda *args, **kwargs: None
    )

    yield

    engine.dispose()
    if os.path.exists("./test_gallery.db"):
        try:
            os.remove("./test_gallery.db")
        except OSError:
            pass


@pytest.fixture(scope="module")
def monkeypatch_module():
    from _pytest.monkeypatch import MonkeyPatch

    mp = MonkeyPatch()
    yield mp
    mp.undo()


def _auth_headers(role: str) -> dict:
    email_by_role = {
        "user": "gallery_user@tronix365.in",
        "blog_author": "gallery_author@tronix365.in",
        "admin": "gallery_admin@tronix365.in",
    }
    token = create_access_token(data={"sub": email_by_role[role], "role": role})
    return {"Authorization": f"Bearer {token}"}


def _make_jpeg_bytes(width: int = 80, height: int = 60, color: str = "purple") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buf, format="JPEG")
    buf.seek(0)
    return buf.getvalue()


def _cleanup_local_upload(url: str) -> None:
    if not url or not url.startswith("/uploads/"):
        return
    fname = os.path.basename(url)
    path = os.path.join(UPLOAD_DIR, fname)
    if os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass


def _reset_gallery_tables():
    db = TestingSessionLocal()
    try:
        db.query(GallerySubmissionDB).delete(synchronize_session=False)
        db.query(GallerySessionDB).delete(synchronize_session=False)
        db.query(UploadedMediaDB).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def test_process_image_exif_orientation_transpose(tmp_path):
    # Create an asymmetric 120x60 landscape image with EXIF Orientation=6 (90 deg CW -> 60x120 portrait)
    src_path = tmp_path / "mobile_portrait.jpg"
    img = Image.new("RGB", (120, 60), color=(255, 0, 0))
    for x in range(60, 120):
        for y in range(60):
            img.putpixel((x, y), (0, 0, 255))

    exif = img.getexif()
    exif[274] = 6  # Orientation: Rotate 90 CW / 270 CCW display transform
    img.save(src_path, format="JPEG", exif=exif)

    out_path = process_image(str(src_path))
    assert out_path.endswith(".webp")
    assert os.path.exists(out_path)
    assert not os.path.exists(src_path)

    with Image.open(out_path) as converted:
        assert converted.size == (60, 120)
        assert converted.getexif().get(274) in (None, 1)


def test_upload_permissions_for_roles(client):
    img_bytes = _make_jpeg_bytes()
    created_urls = []

    try:
        # 1. UserDashboard default upload (no folder) -> allowed for user
        res_user_default = client.post(
            "/upload",
            files={"file": ("avatar.jpg", io.BytesIO(img_bytes), "image/jpeg")},
            headers=_auth_headers("user"),
        )
        assert res_user_default.status_code == 200, res_user_default.text
        created_urls.append(res_user_default.json()["url"])

        # 2. User blocked from product, gallery, and blog folders
        for forbidden_folder in ("tronix365_products", "tronix365_gallery", "tronix365_blogs"):
            res = client.post(
                f"/upload?folder={forbidden_folder}",
                files={"file": ("test.jpg", io.BytesIO(img_bytes), "image/jpeg")},
                headers=_auth_headers("user"),
            )
            assert res.status_code == 403, f"Expected 403 for user on {forbidden_folder}"

        # 3. User allowed on tronix365_community
        res_user_comm = client.post(
            "/upload?folder=tronix365_community",
            files={"file": ("build.jpg", io.BytesIO(img_bytes), "image/jpeg")},
            headers=_auth_headers("user"),
        )
        assert res_user_comm.status_code == 200
        created_urls.append(res_user_comm.json()["url"])

        # 4. Blog author allowed on tronix365_blogs, blocked on product/gallery
        res_author_blog = client.post(
            "/upload?folder=tronix365_blogs",
            files={"file": ("blog.jpg", io.BytesIO(img_bytes), "image/jpeg")},
            headers=_auth_headers("blog_author"),
        )
        assert res_author_blog.status_code == 200
        created_urls.append(res_author_blog.json()["url"])

        for forbidden_folder in ("tronix365_products", "tronix365_gallery"):
            res = client.post(
                f"/upload?folder={forbidden_folder}",
                files={"file": ("test.jpg", io.BytesIO(img_bytes), "image/jpeg")},
                headers=_auth_headers("blog_author"),
            )
            assert res.status_code == 403

        # 5. Admin allowed on product and gallery folders
        for admin_folder in ("tronix365_products", "tronix365_gallery"):
            res = client.post(
                f"/upload?folder={admin_folder}",
                files={"file": ("admin.jpg", io.BytesIO(img_bytes), "image/jpeg")},
                headers=_auth_headers("admin"),
            )
            assert res.status_code == 200
            created_urls.append(res.json()["url"])
    finally:
        for url in created_urls:
            _cleanup_local_upload(url)


def test_admin_gallery_auth_guards(client):
    _reset_gallery_tables()

    endpoints = [
        ("GET", "/admin/gallery", None),
        ("PUT", "/admin/gallery", {"title": "Test", "photos": []}),
        ("POST", "/admin/gallery/sessions", {"title": "Album 2"}),
        ("DELETE", "/admin/gallery/sessions/2", None),
        ("GET", "/admin/gallery/submissions", None),
        ("POST", "/admin/gallery/submissions/1/approve", {}),
        ("POST", "/admin/gallery/submissions/1/reject", {}),
    ]

    for method, path, body in endpoints:
        unauth = client.request(method, path, json=body)
        assert unauth.status_code == 401, f"{method} {path} should require auth"

        forbidden = client.request(method, path, json=body, headers=_auth_headers("user"))
        assert forbidden.status_code == 403, f"{method} {path} should forbid normal user"

    admin_get = client.get("/admin/gallery", headers=_auth_headers("admin"))
    assert admin_get.status_code == 200
    assert admin_get.json()["session"] is None
    assert admin_get.json()["sessions"] == []


def test_gallery_validation_limits_and_invalid_urls(client):
    _reset_gallery_tables()
    headers = _auth_headers("admin")

    # > 18 photos rejected
    too_many = [{"url": f"https://cdn.example.com/photo_{i}.webp"} for i in range(19)]
    res_19 = client.put(
        "/admin/gallery",
        json={"title": "Overflow Gallery", "photos": too_many},
        headers=headers,
    )
    assert res_19.status_code == 422

    # Insecure http / javascript URL rejected
    for bad_url in ("http://example.com/pic.jpg", "javascript:alert(1)", "ftp://example.com/a.jpg"):
        res_url = client.put(
            "/admin/gallery",
            json={"title": "Bad URL", "photos": [{"url": bad_url}]},
            headers=headers,
        )
        assert res_url.status_code == 422

    # > 6 linked products rejected
    res_prods = client.put(
        "/admin/gallery",
        json={
            "title": "Too Many Products",
            "photos": [{"url": "https://cdn.example.com/ok.webp", "product_ids": [1, 2, 3, 4, 5, 6, 7]}],
        },
        headers=headers,
    )
    assert res_prods.status_code == 422


def test_public_gallery_hides_drafts_and_hydrates_products(client):
    _reset_gallery_tables()
    admin_headers = _auth_headers("admin")

    # Save session 1 as unpublished draft first
    res_draft = client.put(
        "/admin/gallery",
        json={
            "title": "Maker Showcase Vol 1",
            "subtitle": "Hardware builds",
            "is_published": False,
            "photos": [
                {
                    "url": "https://cdn.example.com/build1.webp",
                    "caption": "ESP32 Rover",
                    "tag": "Robotics",
                    "maker_name": "Aarav",
                    "product_ids": [101, 102, 999999],
                }
            ],
        },
        headers=admin_headers,
    )
    assert res_draft.status_code == 200
    assert res_draft.json()["session"]["is_published"] is False

    # Public endpoint hides unpublished session
    pub_hidden = client.get("/gallery")
    assert pub_hidden.status_code == 200
    assert pub_hidden.json()["session"] is None
    assert pub_hidden.json()["sessions"] == []

    # Publish session 1
    res_pub = client.put(
        "/admin/gallery",
        json={
            "title": "Maker Showcase Vol 1",
            "subtitle": "Hardware builds",
            "is_published": True,
            "photos": res_draft.json()["session"]["photos"],
        },
        headers=admin_headers,
    )
    assert res_pub.status_code == 200

    pub_res = client.get("/gallery")
    assert pub_res.status_code == 200
    data = pub_res.json()
    assert data["session"] is not None
    assert data["session"]["title"] == "Maker Showcase Vol 1"
    assert len(data["sessions"]) == 1

    photo = data["session"]["photos"][0]
    assert photo["id"]
    assert photo["tag"] == "Robotics"
    assert photo["maker_name"] == "Aarav"
    assert photo["product_ids"] == [101, 102, 999999]
    hydrated = photo["products"]
    assert len(hydrated) == 2
    assert hydrated[0] == {
        "id": 101,
        "title": "ESP32 DevKit V1 (38 Pin)",
        "slug": "esp32-devkit-v1-38-pin",
        "price": 399.0,
        "image": "https://cdn.example.com/esp32.webp",
    }
    assert hydrated[1]["id"] == 102
    assert hydrated[1]["slug"] == "hc-sr04-ultrasonic-sensor"
    assert hydrated[1]["image"] == "https://cdn.example.com/hcsr04.webp"


def test_multi_session_creation_selection_and_deletion(client):
    _reset_gallery_tables()
    admin_headers = _auth_headers("admin")

    # Ensure primary session 1 exists & is published
    client.put(
        "/admin/gallery",
        json={
            "title": "Primary Exhibition",
            "subtitle": "Main board",
            "is_published": True,
            "photos": [{"url": "https://cdn.example.com/main.webp", "caption": "Main"}],
        },
        headers=admin_headers,
    )

    # Create album 2 (initially draft)
    res_create = client.post(
        "/admin/gallery/sessions",
        json={
            "title": "Robotics Hackathon 2026",
            "subtitle": "Campus line followers",
            "category": "Robotics",
            "is_published": False,
        },
        headers=admin_headers,
    )
    assert res_create.status_code == 201, res_create.text
    album2 = res_create.json()["session"]
    album2_id = album2["id"]
    album2_slug = album2["slug"]
    assert album2_id != 1
    assert album2_slug == "robotics-hackathon-2026"
    assert album2["is_published"] is False

    # Public still lists only session 1 while album 2 is draft
    pub_before = client.get("/gallery").json()
    assert [s["id"] for s in pub_before["sessions"]] == [1]
    assert client.get(f"/gallery?session_id={album2_id}").json()["session"] is None

    # Save photos & publish album 2
    res_save2 = client.put(
        "/admin/gallery",
        json={
            "session_id": album2_id,
            "title": "Robotics Hackathon 2026",
            "subtitle": "Campus line followers",
            "category": "Robotics",
            "is_published": True,
            "photos": [{"url": "https://cdn.example.com/bot.webp", "caption": "Line Bot"}],
        },
        headers=admin_headers,
    )
    assert res_save2.status_code == 200

    # Public default returns primary session 1, query params select album 2 by id or slug
    assert client.get("/gallery").json()["session"]["id"] == 1
    assert len(client.get("/gallery").json()["sessions"]) == 2
    assert client.get(f"/gallery?session_id={album2_id}").json()["session"]["id"] == album2_id
    assert client.get(f"/gallery?slug={album2_slug}").json()["session"]["id"] == album2_id

    # Disallow deleting session 1
    res_del_1 = client.delete("/admin/gallery/sessions/1", headers=admin_headers)
    assert res_del_1.status_code == 400

    # Delete album 2 cleanly
    res_del_2 = client.delete(f"/admin/gallery/sessions/{album2_id}", headers=admin_headers)
    assert res_del_2.status_code == 200
    assert [s["id"] for s in res_del_2.json()["sessions"]] == [1]


def test_orphaned_media_cleanup_on_update_and_delete(client):
    _reset_gallery_tables()
    admin_headers = _auth_headers("admin")

    # Upload 2 gallery photos
    img_bytes = _make_jpeg_bytes()
    up1 = client.post(
        "/upload?folder=tronix365_gallery",
        files={"file": ("one.jpg", io.BytesIO(img_bytes), "image/jpeg")},
        headers=admin_headers,
    ).json()["url"]
    up2 = client.post(
        "/upload?folder=tronix365_gallery",
        files={"file": ("two.jpg", io.BytesIO(img_bytes), "image/jpeg")},
        headers=admin_headers,
    ).json()["url"]

    fname1 = os.path.basename(up1)
    fname2 = os.path.basename(up2)
    path1 = os.path.join(UPLOAD_DIR, fname1)
    path2 = os.path.join(UPLOAD_DIR, fname2)

    try:
        assert os.path.exists(path1)
        assert os.path.exists(path2)

        # Save both in session 1, and also reference up1 in session 2
        client.put(
            "/admin/gallery",
            json={
                "title": "Primary",
                "photos": [{"url": up1, "caption": "One"}, {"url": up2, "caption": "Two"}],
            },
            headers=admin_headers,
        )
        s2_id = client.post(
            "/admin/gallery/sessions",
            json={"title": "Secondary", "is_published": True},
            headers=admin_headers,
        ).json()["session"]["id"]
        client.put(
            "/admin/gallery",
            json={
                "session_id": s2_id,
                "title": "Secondary",
                "photos": [{"url": up1, "caption": "Shared One"}],
            },
            headers=admin_headers,
        )

        # Remove BOTH from session 1 -> up2 becomes orphaned & deleted; up1 stays alive because session 2 references it
        res_update = client.put(
            "/admin/gallery",
            json={"title": "Primary", "photos": []},
            headers=admin_headers,
        )
        assert res_update.status_code == 200
        assert not os.path.exists(path2)
        assert os.path.exists(path1)

        db = TestingSessionLocal()
        try:
            assert db.query(UploadedMediaDB).filter(UploadedMediaDB.filename == fname2).first() is None
            assert db.query(UploadedMediaDB).filter(UploadedMediaDB.filename == fname1).first() is not None
        finally:
            db.close()

        # Now delete session 2 -> up1 becomes orphaned & deleted too
        res_del = client.delete(f"/admin/gallery/sessions/{s2_id}", headers=admin_headers)
        assert res_del.status_code == 200
        assert not os.path.exists(path1)

        db = TestingSessionLocal()
        try:
            assert db.query(UploadedMediaDB).filter(UploadedMediaDB.filename == fname1).first() is None
        finally:
            db.close()
    finally:
        _cleanup_local_upload(up1)
        _cleanup_local_upload(up2)


def test_community_submission_and_moderation_workflow(client):
    _reset_gallery_tables()
    user_headers = _auth_headers("user")
    admin_headers = _auth_headers("admin")
    img_bytes = _make_jpeg_bytes()
    uploaded_urls = []

    try:
        # 1. Unauthenticated submit fails
        assert client.post("/gallery/submit", json={"url": "https://cdn.example.com/x.webp"}).status_code == 401
        assert (
            client.post(
                "/gallery/submit-upload",
                files={"file": ("x.jpg", io.BytesIO(img_bytes), "image/jpeg")},
            ).status_code
            == 401
        )

        # 2. Invalid file extension rejected
        bad_upload = client.post(
            "/gallery/submit-upload",
            files={"file": ("script.txt", io.BytesIO(b"hello"), "text/plain")},
            headers=user_headers,
        )
        assert bad_upload.status_code == 400

        # 3. Valid community photo upload succeeds
        good_upload = client.post(
            "/gallery/submit-upload",
            files={"file": ("maker_build.jpg", io.BytesIO(img_bytes), "image/jpeg")},
            headers=user_headers,
        )
        assert good_upload.status_code == 200, good_upload.text
        uploaded_url = good_upload.json()["url"]
        assert uploaded_url.startswith("/uploads/")
        uploaded_urls.append(uploaded_url)

        # 4. Submit build metadata for approval
        sub_res = client.post(
            "/gallery/submit",
            json={
                "url": uploaded_url,
                "caption": "Autonomous Soil Node",
                "maker_name": "Aarav K.",
                "tag": "IoT",
                "project_note": "Runs on solar + ESP32 deep sleep.",
                "product_ids": [101],
            },
            headers=user_headers,
        )
        assert sub_res.status_code == 201, sub_res.text
        sub_id = sub_res.json()["submission"]["id"]
        assert sub_res.json()["submission"]["status"] == "pending"

        # Also create a second submission to reject
        sub2_res = client.post(
            "/gallery/submit",
            json={
                "url": "https://cdn.example.com/rejected_build.webp",
                "caption": "Blurry Prototype",
                "tag": "PCB",
            },
            headers=user_headers,
        )
        assert sub2_res.status_code == 201
        sub2_id = sub2_res.json()["submission"]["id"]

        # 5. Admin lists pending submissions with product hydration & counts
        list_res = client.get("/admin/gallery/submissions?status=pending", headers=admin_headers)
        assert list_res.status_code == 200
        list_data = list_res.json()
        assert list_data["counts"]["pending"] == 2
        assert len(list_data["submissions"]) == 2
        first_sub = next(s for s in list_data["submissions"] if s["id"] == sub_id)
        assert first_sub["products"][0]["slug"] == "esp32-devkit-v1-38-pin"

        # 6. Admin approves submission 1 -> inserted into session 1
        app_res = client.post(
            f"/admin/gallery/submissions/{sub_id}/approve",
            json={"size": "large", "fit": "cover", "admin_note": "Awesome build!"},
            headers=admin_headers,
        )
        assert app_res.status_code == 200, app_res.text
        app_data = app_res.json()
        assert app_data["added_to_session"] is True
        assert app_data["submission"]["status"] == "approved"
        assert len(app_data["session"]["photos"]) == 1
        added_photo = app_data["session"]["photos"][0]
        assert added_photo["url"] == uploaded_url
        assert added_photo["maker_name"] == "Aarav K."
        assert added_photo["tag"] == "IoT"
        assert added_photo["size"] == "large"
        assert added_photo["fit"] == "cover"
        assert added_photo["products"][0]["id"] == 101

        # 7. Admin rejects submission 2
        rej_res = client.post(
            f"/admin/gallery/submissions/{sub2_id}/reject",
            json={"admin_note": "Out of focus, please re-upload."},
            headers=admin_headers,
        )
        assert rej_res.status_code == 200
        assert rej_res.json()["submission"]["status"] == "rejected"
        assert rej_res.json()["submission"]["admin_note"] == "Out of focus, please re-upload."

        # 8. Approving when target session already has 18 photos still marks approved safely
        full_photos = [{"url": f"https://cdn.example.com/full_{i}.webp"} for i in range(18)]
        client.put(
            "/admin/gallery",
            json={"title": "Full Board", "photos": full_photos},
            headers=admin_headers,
        )
        sub3_id = client.post(
            "/gallery/submit",
            json={"url": "https://cdn.example.com/extra_build.webp", "caption": "Extra"},
            headers=user_headers,
        ).json()["submission"]["id"]
        full_app = client.post(
            f"/admin/gallery/submissions/{sub3_id}/approve",
            headers=admin_headers,
        )
        assert full_app.status_code == 200
        assert full_app.json()["submission"]["status"] == "approved"
        assert full_app.json()["added_to_session"] is False
        assert len(full_app.json()["session"]["photos"]) == 18
    finally:
        for url in uploaded_urls:
            _cleanup_local_upload(url)
