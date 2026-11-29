from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, selectinload
from typing import List

from app.core.database import get_db
from app.models import MenuCategory, MenuItem
from app.schemas import MenuCategorySchema

router = APIRouter()

@router.get("", response_model=List[MenuCategorySchema])
def list_categories(db: Session = Depends(get_db)):
    return (
        db.query(MenuCategory)
        .options(
            selectinload(MenuCategory.items).selectinload(MenuItem.variants),
            selectinload(MenuCategory.items).selectinload(MenuItem.addons),
            selectinload(MenuCategory.items).selectinload(MenuItem.allergens)
        )
        .filter(MenuCategory.is_active == True)
        .order_by(MenuCategory.display_order.asc())
        .all()
    )
