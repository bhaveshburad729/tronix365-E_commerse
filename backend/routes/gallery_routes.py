from datetime import datetime, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_admin
from models import GallerySessionDB, UserDB

router = APIRouter(tags=["Gallery"])


class GalleryPhoto(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    caption: str = Field(default="", max_length=180)
    size: Literal["small", "medium", "large"] = "medium"
    fit: Literal["contain", "cover"] = "contain"
    zoom: float = Field(default=1, ge=1, le=3)
    position_x: float = Field(default=50, ge=0, le=100)
    position_y: float = Field(default=50, ge=0, le=100)

    @field_validator("url")
    @classmethod
    def validate_image_url(cls, value: str) -> str:
        value = value.strip()
        if not (value.startswith("https://") or value.startswith("/uploads/")):
            raise ValueError("Image URL must be HTTPS or a site upload path")
        return value

    @field_validator("caption")
    @classmethod
    def trim_caption(cls, value: str) -> str:
        return value.strip()


class GallerySessionPayload(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    subtitle: str = Field(default="", max_length=240)
    photos: List[GalleryPhoto] = Field(min_length=18, max_length=18)

    @field_validator("title")
    @classmethod
    def trim_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Gallery title cannot be empty")
        return value

    @field_validator("subtitle")
    @classmethod
    def trim_subtitle(cls, value: str) -> str:
        return value.strip()


def serialize_session(session: Optional[GallerySessionDB]):
    if not session:
        return None
    return {
        "id": session.id,
        "title": session.title,
        "subtitle": session.subtitle or "",
        "photos": session.photos or [],
        "is_published": session.is_published,
        "updated_at": session.updated_at,
    }


@router.get("/gallery")
def get_public_gallery(db: Session = Depends(get_db)):
    session = (
        db.query(GallerySessionDB)
        .filter(GallerySessionDB.id == 1, GallerySessionDB.is_published.is_(True))
        .first()
    )
    return {"session": serialize_session(session)}


@router.get("/admin/gallery")
def get_admin_gallery(
    _admin: UserDB = Depends(get_current_admin), db: Session = Depends(get_db)
):
    return {"session": serialize_session(db.query(GallerySessionDB).filter(GallerySessionDB.id == 1).first())}


@router.put("/admin/gallery")
def save_admin_gallery(
    payload: GallerySessionPayload,
    _admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    session = db.query(GallerySessionDB).filter(GallerySessionDB.id == 1).first()
    if not session:
        session = GallerySessionDB(id=1)
        db.add(session)

    session.title = payload.title
    session.subtitle = payload.subtitle
    session.photos = [photo.model_dump() for photo in payload.photos]
    session.is_published = True
    session.updated_at = datetime.now(timezone.utc)

    try:
        db.commit()
        db.refresh(session)
    except Exception as error:
        db.rollback()
        raise HTTPException(status_code=500, detail="Gallery could not be saved. Please retry.") from error

    return {"session": serialize_session(session)}
