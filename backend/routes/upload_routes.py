import os
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_user
from models import UserDB
from services.media_service import save_media_to_db, upload_to_cloudinary
from utils import process_image

router = APIRouter(tags=["Uploads"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
ALLOWED_VIDEO_EXTENSIONS = {"mp4", "webm"}


def resolve_authorized_upload_folder(folder: Optional[str], current_user: UserDB) -> str:
    """Validate role permissions for requested upload folder and return canonical folder name."""
    folder_lower = (folder or "").strip().lower()
    if "gallery" in folder_lower or "product" in folder_lower:
        if current_user.role != "admin":
            raise HTTPException(
                status_code=403,
                detail="Access denied. Admin privileges required for this upload folder.",
            )
        return "tronix365_gallery" if "gallery" in folder_lower else "tronix365_products"

    if "blog" in folder_lower:
        if current_user.role not in ("admin", "blog_author"):
            raise HTTPException(
                status_code=403,
                detail="Access denied. Blog author or admin privileges required for blog uploads.",
            )
        return "tronix365_blogs"

    if "community" in folder_lower:
        return "tronix365_community"

    return "tronix365_products" if current_user.role == "admin" else "tronix365_uploads"


def store_validated_image_upload(
    contents: bytes,
    filename: str,
    target_folder: str,
    db: Session,
    max_bytes: int = 5 * 1024 * 1024,
) -> dict:
    """Validate image bytes, optimize with EXIF auto-orientation + WebP, and persist to CDN/DB."""
    file_extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if file_extension not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid file extension. Only images (JPG, PNG, WEBP, GIF) are allowed.",
        )

    if len(contents) > max_bytes:
        max_mb = max(1, max_bytes // (1024 * 1024))
        raise HTTPException(
            status_code=400,
            detail=f"File size exceeds maximum limit of {max_mb}MB.",
        )

    unique_filename = f"{datetime.now().strftime('%Y%m%d%H%M%S')}_{os.urandom(4).hex()}.{file_extension}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)
    optimized_path = file_path

    try:
        with open(file_path, "wb") as buffer:
            buffer.write(contents)

        try:
            with Image.open(file_path) as img:
                img.verify()
        except Exception:
            if os.path.exists(file_path):
                os.remove(file_path)
            raise HTTPException(status_code=400, detail="Invalid or corrupt image file.")

        optimized_path = process_image(file_path)
        final_filename = os.path.basename(optimized_path)

        cloud_url = upload_to_cloudinary(
            optimized_path, folder=target_folder, resource_type="image"
        )

        try:
            with open(optimized_path, "rb") as f:
                img_data = f.read()
            save_media_to_db(db, final_filename, img_data, "image/webp")
        except Exception as err:
            print(f"Warning: Failed to read image for database backup: {err}")

        if cloud_url:
            return {"url": cloud_url, "provider": "cloudinary"}

        return {"url": f"/uploads/{final_filename}"}
    except HTTPException:
        raise
    except Exception as e:
        for candidate in (file_path, optimized_path):
            if candidate and os.path.exists(candidate):
                try:
                    os.remove(candidate)
                except OSError:
                    pass
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    folder: Optional[str] = None,
    current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_folder = resolve_authorized_upload_folder(folder, current_user)
    contents = await file.read()
    return store_validated_image_upload(
        contents=contents,
        filename=file.filename or "",
        target_folder=target_folder,
        db=db,
        max_bytes=5 * 1024 * 1024,
    )


@router.post("/upload/media")
async def upload_media_file(
    file: UploadFile = File(...),
    current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Controlled upload for blog media: images (auto WebP, max 10MB) and videos (MP4/WebM, max 30MB)."""
    if current_user.role not in ("admin", "blog_author"):
        raise HTTPException(
            status_code=403,
            detail="Access denied. Blog author or admin privileges required for blog media uploads.",
        )

    filename = file.filename or ""
    file_extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if file_extension not in (ALLOWED_IMAGE_EXTENSIONS | ALLOWED_VIDEO_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="Invalid file format. Only images (JPG, PNG, WEBP, GIF) and videos (MP4, WEBM) are permitted.",
        )

    contents = await file.read()
    if file_extension in ALLOWED_IMAGE_EXTENSIONS:
        result = store_validated_image_upload(
            contents=contents,
            filename=filename,
            target_folder="tronix365_blogs",
            db=db,
            max_bytes=10 * 1024 * 1024,
        )
        result["media_type"] = "image"
        return result

    if len(contents) > 30 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="File size exceeds maximum allowable limit of 30MB.",
        )

    unique_filename = f"{datetime.now().strftime('%Y%m%d%H%M%S')}_{os.urandom(4).hex()}.{file_extension}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    try:
        with open(file_path, "wb") as buffer:
            buffer.write(contents)

        cloud_url = upload_to_cloudinary(
            file_path, folder="tronix365_blogs", resource_type="video"
        )

        try:
            with open(file_path, "rb") as f:
                vid_data = f.read()
            mime = "video/mp4" if file_extension == "mp4" else "video/webm"
            save_media_to_db(db, unique_filename, vid_data, mime)
        except Exception as err:
            print(f"Warning: Failed to save video to database: {err}")

        if cloud_url:
            return {"url": cloud_url, "media_type": "video", "provider": "cloudinary"}

        return {"url": f"/uploads/{unique_filename}", "media_type": "video"}
    except HTTPException:
        raise
    except Exception as e:
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/upload/multiple")
async def upload_multiple_images(
    files: List[UploadFile] = File(...),
    folder: Optional[str] = None,
    current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload multiple images and return list of URLs."""
    target_folder = resolve_authorized_upload_folder(folder, current_user)

    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    if len(files) > 12:
        raise HTTPException(status_code=400, detail="Cannot upload more than 12 images at once.")

    uploaded_urls = []
    for file in files:
        filename = file.filename or ""
        try:
            contents = await file.read()
            result = store_validated_image_upload(
                contents=contents,
                filename=filename,
                target_folder=target_folder,
                db=db,
                max_bytes=5 * 1024 * 1024,
            )
            uploaded_urls.append(result["url"])
        except HTTPException:
            continue
        except Exception as e:
            print(f"Failed to process upload for file {filename}: {e}")

    return {"urls": uploaded_urls}
