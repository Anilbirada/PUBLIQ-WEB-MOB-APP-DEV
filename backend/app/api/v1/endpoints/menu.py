from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session, selectinload
from typing import List, Optional
from collections import defaultdict

from app.core.database import get_db
from app.models import MenuCategory, MenuItem, MenuVariant
from app.schemas import MenuCategorySchema, MenuItemSchema

router = APIRouter()

@router.get("", response_model=List[MenuCategorySchema])
def get_full_menu(
    outlet_id: Optional[str] = None,
    veg_only: Optional[bool] = None,
    include_alcohol: bool = True,
    search: Optional[str] = None,
    available_only: Optional[bool] = None,
    include_unavailable: bool = False,
    menu_type: Optional[str] = None,
    db: Session = Depends(get_db)
):
    cat_query = db.query(MenuCategory).filter(MenuCategory.is_active == True)
    if menu_type:
        cat_query = cat_query.filter(MenuCategory.menu_type == menu_type.upper())
    if not include_alcohol:
        cat_query = cat_query.filter(MenuCategory.is_alcohol == False)
        
    categories = cat_query.order_by(MenuCategory.display_order.asc()).all()
    
    # Bulk-fetch all matching items in a single query with eager loading to prevent N+1 queries
    item_query = (
        db.query(MenuItem)
        .options(
            selectinload(MenuItem.variants),
            selectinload(MenuItem.addons),
            selectinload(MenuItem.allergens)
        )
        .join(MenuCategory, MenuItem.category_id == MenuCategory.id)
        .filter(MenuCategory.is_active == True)
    )
    if not include_alcohol:
        item_query = item_query.filter(MenuItem.is_alcohol == False, MenuCategory.is_alcohol == False)
    if available_only is True or (not include_unavailable and available_only is not False):
        item_query = item_query.filter(MenuItem.is_available == True)
    if veg_only:
        item_query = item_query.filter(MenuItem.is_veg == True)
    if search:
        item_query = item_query.filter(MenuItem.name.ilike(f"%{search}%"))
        
    all_items = item_query.order_by(MenuItem.name.asc()).all()
    
    items_by_cat = defaultdict(list)
    for item in all_items:
        items_by_cat[item.category_id].append(item)
    
    result = []
    for cat in categories:
        filtered_items = items_by_cat.get(cat.id, [])
        if filtered_items or not search:
            cat_dict = {
                "id": cat.id,
                "name": cat.name,
                "slug": cat.slug,
                "description": cat.description,
                "display_order": cat.display_order,
                "image_url": cat.image_url,
                "is_alcohol": cat.is_alcohol,
                "menu_type": getattr(cat, "menu_type", "BAR" if cat.is_alcohol else "FOOD"),
                "is_active": cat.is_active,
                "items": filtered_items
            }
            result.append(cat_dict)
            
    return result

@router.patch("/items/{item_id}/toggle-availability")
def toggle_item_availability(item_id: str, is_available: Optional[bool] = None, db: Session = Depends(get_db)):
    """
    Toggles or sets the availability of a food or drink item.
    When set to False, customers scanning QR codes cannot order or click it.
    """
    item = db.query(MenuItem).filter(MenuItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Menu item '{item_id}' not found.")
        
    if is_available is not None:
        item.is_available = is_available
    else:
        item.is_available = not item.is_available
        
    db.commit()
    db.refresh(item)
    return {
        "success": True,
        "item_id": item.id,
        "name": item.name,
        "is_available": item.is_available,
        "message": f"{item.name} is now {'AVAILABLE' if item.is_available else 'UNAVAILABLE (86 / OUT OF STOCK)'} for ordering."
    }

@router.post("/import-catalogue")
def trigger_catalogue_import(db: Session = Depends(get_db)):
    """
    Triggers or re-synchronizes the official 407-product drinks and food catalogue
    from the restaurant owner's spreadsheet.
    """
    from scripts.import_excel_menu import run_import
    try:
        run_import(db)
        total_items = db.query(MenuItem).count()
        total_variants = db.query(MenuVariant).count()
        return {
            "success": True,
            "message": "Full menu catalogue successfully synchronized with official price listing.",
            "total_items": total_items,
            "total_variants": total_variants
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Catalogue import error: {str(e)}")
