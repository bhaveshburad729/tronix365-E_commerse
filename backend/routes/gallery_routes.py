import os
import uuid
from datetime import datetime, timezone
from typing import Iterable, List, Literal, Optional

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_admin, get_current_user, limiter
from models import (
    GallerySessionDB,
    GallerySubmissionDB,
    ProductDB,
    UploadedMediaDB,
    UserDB,
)
from routes.feed_routes import frontend_slug
from routes.upload_routes import UPLOAD_DIR, store_validated_image_upload

router = APIRouter(tags=["Gallery"])

MAX_GALLERY_PHOTOS = 18
MAX_LINKED_PRODUCTS = 6


def _validate_gallery_url(value: str) -> str:
    cleaned = value.strip()
    if not (cleaned.startswith("https://") or cleaned.startswith("/uploads/")):
        raise ValueError("Image URL must be HTTPS or a site upload path")
    return cleaned


def _normalize_product_ids(values: Optional[List[int]]) -> List[int]:
    if not values:
        return []
    deduped: List[int] = []
    for item in values:
        pid = int(item)
        if pid <= 0:
            raise ValueError("Product IDs must be positive integers")
        if pid not in deduped:
            deduped.append(pid)
    if len(deduped) > MAX_LINKED_PRODUCTS:
        raise ValueError(f"At most {MAX_LINKED_PRODUCTS} products can be tagged per photo")
    return deduped


class GalleryPhoto(BaseModel):
    id: Optional[str] = Field(default=None, max_length=64)
    url: str = Field(min_length=1, max_length=2048)
    caption: str = Field(default="", max_length=180)
    size: Literal["small", "medium", "large"] = "medium"
    fit: Literal["contain", "cover"] = "contain"
    zoom: float = Field(default=1, ge=1, le=3)
    position_x: float = Field(default=50, ge=0, le=100)
    position_y: float = Field(default=50, ge=0, le=100)
    tag: str = Field(default="", max_length=60)
    maker_name: str = Field(default="", max_length=120)
    product_ids: List[int] = Field(default_factory=list, max_length=MAX_LINKED_PRODUCTS)

    @field_validator("id")
    @classmethod
    def clean_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("url")
    @classmethod
    def validate_image_url(cls, value: str) -> str:
        return _validate_gallery_url(value)

    @field_validator("caption", "tag", "maker_name")
    @classmethod
    def trim_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("product_ids")
    @classmethod
    def validate_product_ids(cls, value: List[int]) -> List[int]:
        return _normalize_product_ids(value)


class GallerySessionPayload(BaseModel):
    session_id: Optional[int] = Field(default=None, ge=1)
    title: str = Field(min_length=1, max_length=160)
    subtitle: str = Field(default="", max_length=240)
    category: str = Field(default="Community", max_length=80)
    slug: Optional[str] = Field(default=None, max_length=160)
    sort_order: Optional[int] = None
    is_published: bool = True
    photos: List[GalleryPhoto] = Field(max_length=MAX_GALLERY_PHOTOS)

    @field_validator("title")
    @classmethod
    def trim_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Gallery title cannot be empty")
        return cleaned

    @field_validator("subtitle")
    @classmethod
    def trim_subtitle(cls, value: str) -> str:
        return value.strip()

    @field_validator("category")
    @classmethod
    def trim_category(cls, value: Optional[str]) -> str:
        cleaned = (value or "").strip()
        return cleaned or "Community"

    @field_validator("slug")
    @classmethod
    def clean_slug(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GallerySessionCreatePayload(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    subtitle: str = Field(default="", max_length=240)
    category: str = Field(default="Community", max_length=80)
    slug: Optional[str] = Field(default=None, max_length=160)
    sort_order: Optional[int] = None
    is_published: bool = False

    @field_validator("title")
    @classmethod
    def trim_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Gallery title cannot be empty")
        return cleaned

    @field_validator("subtitle")
    @classmethod
    def trim_subtitle(cls, value: str) -> str:
        return value.strip()

    @field_validator("category")
    @classmethod
    def trim_category(cls, value: Optional[str]) -> str:
        cleaned = (value or "").strip()
        return cleaned or "Community"

    @field_validator("slug")
    @classmethod
    def clean_slug(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GallerySubmissionCreate(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    caption: str = Field(default="", max_length=180)
    maker_name: Optional[str] = Field(default=None, max_length=120)
    tag: str = Field(default="Community", max_length=60)
    project_note: str = Field(default="", max_length=400)
    product_ids: List[int] = Field(default_factory=list, max_length=MAX_LINKED_PRODUCTS)
    session_id: Optional[int] = Field(default=None, ge=1)

    @field_validator("url")
    @classmethod
    def validate_image_url(cls, value: str) -> str:
        return _validate_gallery_url(value)

    @field_validator("caption", "project_note")
    @classmethod
    def trim_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("tag")
    @classmethod
    def trim_tag(cls, value: Optional[str]) -> str:
        cleaned = (value or "").strip()
        return cleaned or "Community"

    @field_validator("maker_name")
    @classmethod
    def trim_maker_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("product_ids")
    @classmethod
    def validate_product_ids(cls, value: List[int]) -> List[int]:
        return _normalize_product_ids(value)


class GallerySubmissionApprovePayload(BaseModel):
    session_id: Optional[int] = Field(default=None, ge=1)
    add_to_session: bool = True
    size: Literal["small", "medium", "large"] = "medium"
    fit: Literal["contain", "cover"] = "contain"
    admin_note: Optional[str] = Field(default=None, max_length=240)

    @field_validator("admin_note")
    @classmethod
    def trim_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GallerySubmissionRejectPayload(BaseModel):
    admin_note: Optional[str] = Field(default=None, max_length=240)

    @field_validator("admin_note")
    @classmethod
    def trim_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


def _session_slug_for(session: GallerySessionDB) -> str:
    if session.slug and session.slug.strip():
        return session.slug.strip()
    computed = frontend_slug(session.title)
    return computed or f"session-{session.id}"


def _get_unique_session_slug(
    db: Session, base_text: str, exclude_id: Optional[int] = None
) -> str:
    base = frontend_slug(base_text) or "gallery"
    candidate = base
    counter = 1
    while True:
        query = db.query(GallerySessionDB).filter(GallerySessionDB.slug == candidate)
        if exclude_id is not None:
            query = query.filter(GallerySessionDB.id != exclude_id)
        if not query.first():
            return candidate
        counter += 1
        candidate = f"{base}-{counter}"


def _resolve_product_thumbnail(product: ProductDB) -> Optional[str]:
    if product.image and isinstance(product.image, str) and product.image.strip():
        return product.image.strip()
    if isinstance(product.images, list):
        for item in product.images:
            if isinstance(item, str) and item.strip():
                return item.strip()
    return None


def _build_products_map(db: Optional[Session], product_ids: Iterable[int]) -> dict[int, dict]:
    if db is None:
        return {}
    clean_ids = sorted({int(pid) for pid in product_ids if isinstance(pid, int) and pid > 0})
    if not clean_ids:
        return {}
    rows = db.query(ProductDB).filter(ProductDB.id.in_(clean_ids)).all()
    return {
        prod.id: {
            "id": prod.id,
            "title": prod.title,
            "slug": frontend_slug(prod.title),
            "price": prod.price,
            "image": _resolve_product_thumbnail(prod),
        }
        for prod in rows
    }


def _normalize_stored_photo(
    raw_photo: dict, index: int, products_map: dict[int, dict]
) -> dict:
    raw_pids = raw_photo.get("product_ids") or []
    clean_pids: List[int] = []
    for item in raw_pids:
        try:
            pid = int(item)
        except (TypeError, ValueError):
            continue
        if pid > 0 and pid not in clean_pids:
            clean_pids.append(pid)
        if len(clean_pids) >= MAX_LINKED_PRODUCTS:
            break

    zoom_raw = raw_photo.get("zoom")
    pos_x_raw = raw_photo.get("position_x")
    pos_y_raw = raw_photo.get("position_y")

    return {
        "id": raw_photo.get("id") or f"frame-{index + 1}",
        "url": raw_photo.get("url", ""),
        "caption": raw_photo.get("caption") or "",
        "size": raw_photo.get("size") or "medium",
        "fit": raw_photo.get("fit") or "contain",
        "zoom": zoom_raw if zoom_raw is not None else 1,
        "position_x": pos_x_raw if pos_x_raw is not None else 50,
        "position_y": pos_y_raw if pos_y_raw is not None else 50,
        "tag": raw_photo.get("tag") or "",
        "maker_name": raw_photo.get("maker_name") or "",
        "product_ids": clean_pids,
        "products": [products_map[pid] for pid in clean_pids if pid in products_map],
    }


def serialize_session_summary(session: GallerySessionDB) -> dict:
    return {
        "id": session.id,
        "slug": _session_slug_for(session),
        "title": session.title,
        "subtitle": session.subtitle or "",
        "category": session.category or "Community",
        "sort_order": session.sort_order if session.sort_order is not None else 0,
        "photo_count": len(session.photos or []),
        "is_published": bool(session.is_published),
        "updated_at": session.updated_at,
    }


def serialize_session(
    session: Optional[GallerySessionDB],
    db: Optional[Session] = None,
    hydrate_products: bool = True,
) -> Optional[dict]:
    if not session:
        return None
    raw_photos = [p for p in (session.photos or []) if isinstance(p, dict)]
    products_map: dict[int, dict] = {}
    if hydrate_products and db is not None:
        all_pids: List[int] = []
        for photo in raw_photos:
            for pid in photo.get("product_ids") or []:
                if isinstance(pid, int) and pid > 0:
                    all_pids.append(pid)
        products_map = _build_products_map(db, all_pids)

    photos = [
        _normalize_stored_photo(photo, index, products_map)
        for index, photo in enumerate(raw_photos)
    ]

    return {
        "id": session.id,
        "slug": _session_slug_for(session),
        "title": session.title,
        "subtitle": session.subtitle or "",
        "category": session.category or "Community",
        "sort_order": session.sort_order if session.sort_order is not None else 0,
        "photos": photos,
        "is_published": bool(session.is_published),
        "created_at": session.created_at,
        "updated_at": session.updated_at,
    }


def serialize_submission(
    submission: GallerySubmissionDB,
    db: Optional[Session] = None,
    products_map: Optional[dict[int, dict]] = None,
) -> dict:
    raw_pids = [
        pid for pid in (submission.product_ids or []) if isinstance(pid, int) and pid > 0
    ]
    resolved_map = products_map if products_map is not None else _build_products_map(db, raw_pids)
    return {
        "id": submission.id,
        "user_id": submission.user_id,
        "maker_name": submission.maker_name or "",
        "url": submission.url,
        "caption": submission.caption or "",
        "tag": submission.tag or "Community",
        "project_note": submission.project_note or "",
        "product_ids": raw_pids,
        "products": [resolved_map[pid] for pid in raw_pids if pid in resolved_map],
        "session_id": submission.session_id or 1,
        "status": submission.status,
        "admin_note": submission.admin_note,
        "created_at": submission.created_at,
        "reviewed_at": submission.reviewed_at,
    }


def _extract_local_upload_urls(photos: Iterable[dict]) -> set[str]:
    urls: set[str] = set()
    for photo in photos:
        if not isinstance(photo, dict):
            continue
        url = (photo.get("url") or "").strip()
        if url.startswith("/uploads/"):
            urls.add(url)
    return urls


def _local_upload_filename(url: str) -> str:
    clean_path = url.split("?", 1)[0].rstrip("/")
    if not clean_path.startswith("/uploads/"):
        return ""
    filename = os.path.basename(clean_path)
    return filename if clean_path == f"/uploads/{filename}" else ""


def _cleanup_orphaned_gallery_media(db: Session, candidate_urls: set[str]) -> None:
    """Remove local /uploads/ files & UploadedMediaDB rows no longer referenced by any gallery record."""
    if not candidate_urls:
        return

    candidate_filenames = {
        fname for fname in (_local_upload_filename(url) for url in candidate_urls) if fname
    }
    if not candidate_filenames:
        return

    active_filenames: set[str] = set()
    for session_row in db.query(GallerySessionDB).all():
        for url in _extract_local_upload_urls(session_row.photos or []):
            fname = _local_upload_filename(url)
            if fname:
                active_filenames.add(fname)

    for (sub_url,) in db.query(GallerySubmissionDB.url).all():
        if isinstance(sub_url, str):
            fname = _local_upload_filename(sub_url.strip())
            if fname:
                active_filenames.add(fname)

    orphans = candidate_filenames - active_filenames
    if not orphans:
        return

    for filename in orphans:
        disk_path = os.path.join(UPLOAD_DIR, filename)
        if os.path.exists(disk_path) and os.path.isfile(disk_path):
            try:
                os.remove(disk_path)
            except OSError:
                pass

    try:
        db.query(UploadedMediaDB).filter(
            UploadedMediaDB.filename.in_(list(orphans))
        ).delete(synchronize_session=False)
        db.commit()
    except Exception:
        db.rollback()


def _ordered_sessions_query(db: Session):
    return db.query(GallerySessionDB).order_by(
        func.coalesce(GallerySessionDB.sort_order, 0).asc(),
        GallerySessionDB.id.asc(),
    )


def _get_primary_session(
    db: Session, exclude_id: Optional[int] = None
) -> Optional[GallerySessionDB]:
    id_one_query = db.query(GallerySessionDB).filter(GallerySessionDB.id == 1)
    if exclude_id is not None:
        id_one_query = id_one_query.filter(GallerySessionDB.id != exclude_id)
    primary = id_one_query.first()
    if primary:
        return primary

    ordered_query = _ordered_sessions_query(db)
    if exclude_id is not None:
        ordered_query = ordered_query.filter(GallerySessionDB.id != exclude_id)
    return ordered_query.first()


def _create_default_session(
    db: Session, is_published: bool = False
) -> GallerySessionDB:
    session = GallerySessionDB(
        slug=_get_unique_session_slug(db, "Capture the moment"),
        title="Capture the moment",
        subtitle="",
        category="Community",
        photos=[],
        is_published=is_published,
        sort_order=0,
    )
    db.add(session)
    db.flush()
    return session


def _resolve_target_session(
    db: Session,
    requested_session_id: Optional[int],
    *,
    create_if_empty: bool = False,
    not_found_detail: str = "Gallery session not found",
) -> GallerySessionDB:
    if requested_session_id is not None:
        session = (
            db.query(GallerySessionDB)
            .filter(GallerySessionDB.id == requested_session_id)
            .first()
        )
        if session:
            return session
        if (
            requested_session_id == 1
            and create_if_empty
            and _ordered_sessions_query(db).first() is None
        ):
            return _create_default_session(db)
        raise HTTPException(status_code=404, detail=not_found_detail)

    session = _get_primary_session(db)
    if session:
        return session
    if create_if_empty:
        return _create_default_session(db)
    raise HTTPException(status_code=404, detail=not_found_detail)


@router.get("/gallery")
def get_public_gallery(
    session_id: Optional[int] = Query(default=None, ge=1),
    slug: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    published_sessions = (
        _ordered_sessions_query(db)
        .filter(GallerySessionDB.is_published.is_(True))
        .all()
    )
    summaries = [serialize_session_summary(s) for s in published_sessions]

    active_session: Optional[GallerySessionDB] = None
    if session_id is not None:
        active_session = next(
            (s for s in published_sessions if s.id == session_id), None
        )
    elif slug and slug.strip():
        target_slug = slug.strip().lower()
        active_session = next(
            (s for s in published_sessions if _session_slug_for(s).lower() == target_slug),
            None,
        )
    elif published_sessions:
        active_session = published_sessions[0]

    return {
        "session": serialize_session(active_session, db=db, hydrate_products=True),
        "sessions": summaries,
    }


@router.get("/admin/gallery")
def get_admin_gallery(
    session_id: Optional[int] = Query(default=None, ge=1),
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    all_sessions = _ordered_sessions_query(db).all()
    summaries = [serialize_session_summary(s) for s in all_sessions]

    if session_id is not None:
        active_session = next((s for s in all_sessions if s.id == session_id), None)
        if not active_session:
            raise HTTPException(status_code=404, detail="Gallery session not found")
    else:
        active_session = next((s for s in all_sessions if s.id == 1), None)
        if not active_session and all_sessions:
            active_session = all_sessions[0]

    return {
        "session": serialize_session(active_session, db=db, hydrate_products=True),
        "sessions": summaries,
    }


@router.post("/admin/gallery/sessions", status_code=201)
def create_admin_gallery_session(
    payload: GallerySessionCreatePayload,
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    existing = _ordered_sessions_query(db).all()
    sort_order = (
        payload.sort_order
        if payload.sort_order is not None
        else (max((s.sort_order or 0 for s in existing), default=-1) + 1)
    )
    unique_slug = _get_unique_session_slug(db, payload.slug or payload.title)

    new_session = GallerySessionDB(
        slug=unique_slug,
        title=payload.title,
        subtitle=payload.subtitle,
        category=payload.category,
        photos=[],
        is_published=payload.is_published,
        sort_order=sort_order,
    )
    db.add(new_session)
    try:
        db.commit()
        db.refresh(new_session)
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Gallery album could not be created. Please retry."
        ) from error

    all_sessions = _ordered_sessions_query(db).all()
    return {
        "session": serialize_session(new_session, db=db, hydrate_products=True),
        "sessions": [serialize_session_summary(s) for s in all_sessions],
    }


@router.put("/admin/gallery")
def save_admin_gallery(
    payload: GallerySessionPayload,
    session_id: Optional[int] = Query(default=None, ge=1),
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    requested_session_id = (
        session_id if session_id is not None else payload.session_id
    )
    session = _resolve_target_session(
        db,
        requested_session_id,
        create_if_empty=True,
        not_found_detail="Gallery session not found",
    )

    previous_urls = _extract_local_upload_urls(session.photos or [])

    normalized_photos = []
    for photo in payload.photos:
        photo_dict = photo.model_dump()
        if not photo_dict.get("id"):
            photo_dict["id"] = f"gp_{uuid.uuid4().hex[:12]}"
        normalized_photos.append(photo_dict)

    session.title = payload.title
    session.subtitle = payload.subtitle
    session.category = payload.category
    session.photos = normalized_photos
    session.is_published = payload.is_published
    if payload.sort_order is not None:
        session.sort_order = payload.sort_order
    elif session.sort_order is None:
        session.sort_order = 0

    if payload.slug:
        session.slug = _get_unique_session_slug(
            db, payload.slug, exclude_id=session.id
        )
    elif not session.slug:
        session.slug = _get_unique_session_slug(
            db, payload.title, exclude_id=session.id
        )

    session.updated_at = datetime.now(timezone.utc)

    try:
        db.commit()
        db.refresh(session)
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Gallery could not be saved. Please retry."
        ) from error

    new_urls = _extract_local_upload_urls(normalized_photos)
    _cleanup_orphaned_gallery_media(db, previous_urls - new_urls)

    all_sessions = _ordered_sessions_query(db).all()
    return {
        "session": serialize_session(session, db=db, hydrate_products=True),
        "sessions": [serialize_session_summary(s) for s in all_sessions],
    }


@router.delete("/admin/gallery/sessions/{session_id}")
def delete_admin_gallery_session(
    session_id: int,
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if session_id == 1:
        raise HTTPException(
            status_code=400, detail="Primary gallery session cannot be deleted."
        )

    session = (
        db.query(GallerySessionDB).filter(GallerySessionDB.id == session_id).first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Gallery session not found")

    fallback_session = _get_primary_session(db, exclude_id=session_id)
    if not fallback_session:
        raise HTTPException(
            status_code=400, detail="Primary gallery session cannot be deleted."
        )

    previous_urls = _extract_local_upload_urls(session.photos or [])
    db.query(GallerySubmissionDB).filter(
        GallerySubmissionDB.session_id == session_id
    ).update(
        {GallerySubmissionDB.session_id: fallback_session.id},
        synchronize_session=False,
    )
    db.delete(session)
    db.commit()

    _cleanup_orphaned_gallery_media(db, previous_urls)

    all_sessions = _ordered_sessions_query(db).all()
    return {
        "message": "Gallery session deleted.",
        "deleted_id": session_id,
        "sessions": [serialize_session_summary(s) for s in all_sessions],
    }


@router.post("/gallery/submit-upload")
@limiter.limit("15/minute")
async def upload_community_gallery_photo(
    request: Request,
    file: UploadFile = File(...),
    _current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    contents = await file.read()
    return store_validated_image_upload(
        contents=contents,
        filename=file.filename or "",
        target_folder="tronix365_community",
        db=db,
        max_bytes=5 * 1024 * 1024,
    )


@router.post("/gallery/submit", status_code=201)
@limiter.limit("10/minute")
def submit_community_gallery_photo(
    request: Request,
    payload: GallerySubmissionCreate,
    current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_session = _resolve_target_session(
        db,
        payload.session_id,
        create_if_empty=True,
        not_found_detail="Target gallery session not found",
    )

    fallback_maker = (
        (current_user.full_name or "").strip()
        or (current_user.email.split("@")[0] if current_user.email else "Maker")
    )
    maker_name = payload.maker_name or fallback_maker

    submission = GallerySubmissionDB(
        user_id=current_user.id,
        maker_name=maker_name,
        url=payload.url,
        caption=payload.caption,
        tag=payload.tag,
        project_note=payload.project_note,
        product_ids=payload.product_ids,
        session_id=target_session.id,
        status="pending",
    )
    db.add(submission)
    db.commit()
    db.refresh(submission)

    return {
        "message": "Your build photo has been submitted for admin review.",
        "submission": serialize_submission(submission, db=db),
    }


@router.get("/admin/gallery/submissions")
def get_admin_gallery_submissions(
    status: Optional[str] = Query(default=None),
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(GallerySubmissionDB)
    normalized_status = (status or "").strip().lower()
    if normalized_status and normalized_status != "all":
        query = query.filter(GallerySubmissionDB.status == normalized_status)

    rows = query.order_by(
        GallerySubmissionDB.created_at.desc(),
        GallerySubmissionDB.id.desc(),
    ).all()

    all_pids: List[int] = []
    for row in rows:
        for pid in row.product_ids or []:
            if isinstance(pid, int) and pid > 0:
                all_pids.append(pid)
    products_map = _build_products_map(db, all_pids)

    count_rows = (
        db.query(GallerySubmissionDB.status, func.count(GallerySubmissionDB.id))
        .group_by(GallerySubmissionDB.status)
        .all()
    )
    counts = {"pending": 0, "approved": 0, "rejected": 0}
    for sub_status, cnt in count_rows:
        if sub_status in counts:
            counts[sub_status] = int(cnt)
    counts["all"] = sum(counts.values())

    return {
        "submissions": [
            serialize_submission(row, db=db, products_map=products_map) for row in rows
        ],
        "counts": counts,
    }


@router.post("/admin/gallery/submissions/{submission_id}/approve")
def approve_gallery_submission(
    submission_id: int,
    payload: Optional[GallerySubmissionApprovePayload] = Body(default=None),
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    submission = (
        db.query(GallerySubmissionDB)
        .filter(GallerySubmissionDB.id == submission_id)
        .first()
    )
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    add_to_session = payload.add_to_session if payload is not None else True
    requested_session_id = (
        payload.session_id if payload and payload.session_id is not None else None
    )

    target_session: Optional[GallerySessionDB] = None
    added_to_session = False
    message = "Submission approved."

    if add_to_session:
        if requested_session_id is not None:
            target_session = _resolve_target_session(
                db,
                requested_session_id,
                create_if_empty=True,
                not_found_detail="Target gallery session not found",
            )
        elif submission.session_id is not None:
            target_session = (
                db.query(GallerySessionDB)
                .filter(GallerySessionDB.id == submission.session_id)
                .first()
            )
            if not target_session:
                if submission.session_id == 1:
                    target_session = _resolve_target_session(
                        db,
                        None,
                        create_if_empty=True,
                        not_found_detail="Target gallery session not found",
                    )
                    submission.session_id = target_session.id
                else:
                    raise HTTPException(
                        status_code=404, detail="Target gallery session not found"
                    )
        else:
            target_session = _resolve_target_session(
                db,
                None,
                create_if_empty=True,
                not_found_detail="Target gallery session not found",
            )
            submission.session_id = target_session.id

        current_photos = [p for p in (target_session.photos or []) if isinstance(p, dict)]
        expected_id = f"sub_{submission.id}"
        already_in_session = any(
            p.get("id") == expected_id or p.get("url") == submission.url
            for p in current_photos
        )

        if already_in_session:
            added_to_session = True
            message = "Submission approved (already present in target session)."
        elif len(current_photos) < MAX_GALLERY_PHOTOS:
            new_photo = {
                "id": expected_id,
                "url": submission.url,
                "caption": submission.caption or "",
                "size": payload.size if payload is not None else "medium",
                "fit": payload.fit if payload is not None else "contain",
                "zoom": 1,
                "position_x": 50,
                "position_y": 50,
                "tag": submission.tag or "Community",
                "maker_name": submission.maker_name or "",
                "product_ids": list(submission.product_ids or []),
            }
            target_session.photos = [*current_photos, new_photo]
            target_session.updated_at = datetime.now(timezone.utc)
            added_to_session = True
            message = "Submission approved and added to gallery session."
        else:
            message = (
                f"Submission approved, but target session already has "
                f"{MAX_GALLERY_PHOTOS} photos."
            )

    submission.status = "approved"
    submission.reviewed_at = datetime.now(timezone.utc)
    if payload is not None and payload.admin_note is not None:
        submission.admin_note = payload.admin_note

    db.commit()
    db.refresh(submission)
    if target_session is not None:
        db.refresh(target_session)

    return {
        "message": message,
        "added_to_session": added_to_session,
        "submission": serialize_submission(submission, db=db),
        "session": (
            serialize_session(target_session, db=db, hydrate_products=True)
            if target_session is not None
            else None
        ),
    }


@router.post("/admin/gallery/submissions/{submission_id}/reject")
def reject_gallery_submission(
    submission_id: int,
    payload: Optional[GallerySubmissionRejectPayload] = Body(default=None),
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    submission = (
        db.query(GallerySubmissionDB)
        .filter(GallerySubmissionDB.id == submission_id)
        .first()
    )
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    submission.status = "rejected"
    submission.reviewed_at = datetime.now(timezone.utc)
    if payload is not None and payload.admin_note is not None:
        submission.admin_note = payload.admin_note

    db.commit()
    db.refresh(submission)

    return {
        "message": "Submission rejected.",
        "submission": serialize_submission(submission, db=db),
    }
