from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Depends, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from database import get_db
from models import ProductDB, ReviewDB, ReviewCreate, ReviewResponse, UserDB
from deps import get_current_user, get_current_admin
from utils import sanitize_html

router = APIRouter(tags=["Reviews"])


class AdminReviewCreate(BaseModel):
    user_name: str = Field(min_length=1, max_length=120)
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=1, max_length=5000)
    product_id: Optional[int] = None
    source: str = "Google"
    source_url: Optional[str] = None
    created_at: Optional[str] = None
    is_published: bool = True

    @field_validator("comment", mode="before")
    @classmethod
    def clean_comment(cls, value):
        return sanitize_html(value)


class ReviewVisibilityUpdate(BaseModel):
    is_published: bool


def serialize_review(review: ReviewDB, product: Optional[ProductDB] = None):
    return {
        "id": review.id,
        "product_id": review.product_id,
        "product_title": product.title if product else None,
        "rating": review.rating,
        "comment": review.comment,
        "user_name": review.user_name or "Customer",
        "user_email": review.user_email,
        "created_at": review.created_at,
        "source": review.source or "website",
        "source_url": review.source_url,
        "is_published": bool(review.is_published),
    }


@router.post("/products/{product_id}/reviews", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_review(
    product_id: int,
    review: ReviewCreate,
    current_user: UserDB = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = db.query(ProductDB).filter(ProductDB.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    if review.rating < 1 or review.rating > 5:
        raise HTTPException(status_code=422, detail="Rating must be between 1 and 5")

    new_review = ReviewDB(
        product_id=product_id,
        user_id=current_user.id,
        user_email=current_user.email,
        user_name=current_user.full_name or "Customer",
        rating=review.rating,
        comment=review.comment,
        created_at=datetime.utcnow().isoformat(),
        source="website",
        is_published=False,
    )
    db.add(new_review)
    db.commit()
    db.refresh(new_review)
    return new_review


@router.get("/products/{product_id}/reviews", response_model=List[ReviewResponse])
async def get_product_reviews(product_id: int, db: Session = Depends(get_db)):
    return (
        db.query(ReviewDB)
        .filter(ReviewDB.product_id == product_id, ReviewDB.is_published.is_(True))
        .order_by(ReviewDB.created_at.desc())
        .all()
    )


@router.get("/reviews/latest")
async def get_latest_reviews(db: Session = Depends(get_db)):
    rows = (
        db.query(ReviewDB, ProductDB)
        .outerjoin(ProductDB, ReviewDB.product_id == ProductDB.id)
        .filter(ReviewDB.is_published.is_(True))
        .order_by(ReviewDB.created_at.desc())
        .limit(60)
        .all()
    )
    return [serialize_review(review, product) for review, product in rows]


@router.get("/admin/reviews")
async def get_admin_reviews(
    admin: UserDB = Depends(get_current_admin), db: Session = Depends(get_db)
):
    rows = (
        db.query(ReviewDB, ProductDB)
        .outerjoin(ProductDB, ReviewDB.product_id == ProductDB.id)
        .order_by(ReviewDB.created_at.desc())
        .limit(500)
        .all()
    )
    return [serialize_review(review, product) for review, product in rows]


@router.post("/admin/reviews", status_code=status.HTTP_201_CREATED)
async def add_admin_review(
    review: AdminReviewCreate,
    admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if review.product_id is not None and not db.query(ProductDB.id).filter(ProductDB.id == review.product_id).first():
        raise HTTPException(status_code=404, detail="Product not found")
    created_at = review.created_at
    if created_at:
        try:
            created_at = datetime.fromisoformat(created_at.replace("Z", "+00:00")).isoformat()
        except ValueError:
            raise HTTPException(status_code=422, detail="Review date must be ISO format (YYYY-MM-DD)")
    else:
        created_at = datetime.utcnow().isoformat()
    record = ReviewDB(
        product_id=review.product_id,
        user_id=None,
        user_email="",
        user_name=review.user_name.strip(),
        rating=review.rating,
        comment=review.comment,
        created_at=created_at,
        source=review.source.strip()[:40] or "Imported",
        source_url=review.source_url,
        is_published=review.is_published,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    product = db.query(ProductDB).filter(ProductDB.id == record.product_id).first() if record.product_id else None
    return serialize_review(record, product)


@router.patch("/admin/reviews/{review_id}")
async def update_review_visibility(
    review_id: int,
    update: ReviewVisibilityUpdate,
    admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.query(ReviewDB).filter(ReviewDB.id == review_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Review not found")
    record.is_published = update.is_published
    db.commit()
    product = db.query(ProductDB).filter(ProductDB.id == record.product_id).first() if record.product_id else None
    return serialize_review(record, product)


@router.delete("/admin/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_review(
    review_id: int,
    admin: UserDB = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.query(ReviewDB).filter(ReviewDB.id == review_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Review not found")
    db.delete(record)
    db.commit()
