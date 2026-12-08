import os
import shutil
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import MenuCategory, MenuItem, MenuPdfDocument, MenuPdfDraftItem
from app.services.pdf_menu_extractor import (
    deactivate_menu_type_items,
    extract_menu_items_from_pdf,
    publish_pdf_drafts_to_menu,
)

router = APIRouter()

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../../"))
UPLOAD_MENUS_DIR = os.path.join(BASE_DIR, "uploads", "menus")
FRONTEND_MENUS_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", "public", "menus"))
os.makedirs(UPLOAD_MENUS_DIR, exist_ok=True)


class DraftItemCreateRequest(BaseModel):
    category_name: str
    item_name: str
    size_qty: Optional[str] = None
    price: float
    is_veg: bool = False
    is_included: bool = True


class DraftItemUpdateRequest(BaseModel):
    category_name: Optional[str] = None
    item_name: Optional[str] = None
    size_qty: Optional[str] = None
    price: Optional[float] = None
    is_veg: Optional[bool] = None
    is_included: Optional[bool] = None
    needs_review: Optional[bool] = None


def _normalize_menu_type(menu_type: str) -> str:
    norm = (menu_type or "").strip().upper()
    if norm not in ("FOOD", "BAR"):
        raise HTTPException(status_code=400, detail="menu_type must be either 'FOOD' or 'BAR'.")
    return norm


def _serialize_doc(doc: Optional[MenuPdfDocument], active_items_count: int) -> Optional[dict]:
    if not doc:
        return None
    return {
        "id": doc.id,
        "menu_type": doc.menu_type,
        "original_filename": doc.original_filename,
        "stored_filename": doc.stored_filename,
        "file_size_bytes": doc.file_size_bytes,
        "page_count": doc.page_count,
        "is_active": doc.is_active,
        "uploaded_by": doc.uploaded_by,
        "uploaded_at": doc.uploaded_at.isoformat() if doc.uploaded_at else None,
        "published_at": doc.published_at.isoformat() if doc.published_at else None,
        "view_url": f"/api/v1/menu/pdf/file/{doc.menu_type}",
        "download_url": f"/api/v1/menu/pdf/file/{doc.menu_type}?download=1",
        "active_items_count": active_items_count,
    }


def _serialize_draft(d: MenuPdfDraftItem) -> dict:
    return {
        "id": d.id,
        "document_id": d.document_id,
        "menu_type": d.menu_type,
        "category_name": d.category_name,
        "item_name": d.item_name,
        "size_qty": d.size_qty,
        "price": d.price,
        "is_veg": d.is_veg,
        "needs_review": d.needs_review,
        "review_reason": d.review_reason,
        "is_included": d.is_included,
        "page_number": d.page_number,
        "raw_line": d.raw_line,
    }


@router.get("/active")
def get_active_menu_pdfs(db: Session = Depends(get_db)):
    """Returns active Food and Bar PDF metadata without ever mixing the two."""
    result = {}
    for mt in ("FOOD", "BAR"):
        doc = (
            db.query(MenuPdfDocument)
            .filter(MenuPdfDocument.menu_type == mt, MenuPdfDocument.is_active == True)
            .order_by(MenuPdfDocument.uploaded_at.desc())
            .first()
        )
        active_items = (
            db.query(MenuItem)
            .join(MenuCategory, MenuItem.category_id == MenuCategory.id)
            .filter(
                MenuCategory.is_active == True,
                MenuItem.is_available == True,
                MenuItem.menu_type == mt,
            )
            .count()
        )
        result[mt.lower()] = _serialize_doc(doc, active_items)
    return result


@router.get("/file/{menu_type}")
def get_menu_pdf_file(
    menu_type: str,
    download: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Streams the exact active uploaded PDF for FOOD or BAR."""
    mt = _normalize_menu_type(menu_type)
    doc = (
        db.query(MenuPdfDocument)
        .filter(MenuPdfDocument.menu_type == mt, MenuPdfDocument.is_active == True)
        .order_by(MenuPdfDocument.uploaded_at.desc())
        .first()
    )
    if not doc:
        # Fallback to latest uploaded draft doc if not yet published
        doc = (
            db.query(MenuPdfDocument)
            .filter(MenuPdfDocument.menu_type == mt)
            .order_by(MenuPdfDocument.uploaded_at.desc())
            .first()
        )
    if not doc or not os.path.exists(doc.file_path):
        raise HTTPException(
            status_code=404,
            detail=f"Official {mt.title()} Menu PDF has not been uploaded yet.",
        )

    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=doc.file_path,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{doc.original_filename}"'},
    )


@router.post("/upload")
async def upload_menu_pdf(
    menu_type: str = Form(...),
    uploaded_by: Optional[str] = Form("Admin"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Uploads a Food or Bar PDF, extracts menu items into reviewable drafts, and returns them."""
    mt = _normalize_menu_type(menu_type)
    filename = file.filename or f"publiq-{mt.lower()}-menu.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files (.pdf) are supported.")

    os.makedirs(UPLOAD_MENUS_DIR, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    stored_filename = f"publiq-{mt.lower()}-menu-{ts}.pdf"
    dest_path = os.path.join(UPLOAD_MENUS_DIR, stored_filename)

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    with open(dest_path, "wb") as f:
        f.write(content)

    # Also mirror to frontend/public/menus/publiq-{type}-menu.pdf when writable (skip test uploads)
    if (uploaded_by or "").lower() != "pytest" and os.path.isdir(os.path.dirname(FRONTEND_MENUS_DIR)):
        os.makedirs(FRONTEND_MENUS_DIR, exist_ok=True)
        try:
            shutil.copy2(dest_path, os.path.join(FRONTEND_MENUS_DIR, f"publiq-{mt.lower()}-menu.pdf"))
        except Exception:
            pass

    try:
        page_count, extracted_items = extract_menu_items_from_pdf(dest_path, mt)
    except Exception as ex:
        raise HTTPException(status_code=422, detail=f"Failed to read PDF: {ex}")

    doc = MenuPdfDocument(
        menu_type=mt,
        original_filename=filename,
        stored_filename=stored_filename,
        file_path=dest_path,
        file_size_bytes=len(content),
        page_count=page_count,
        is_active=False,
        uploaded_by=uploaded_by,
    )
    db.add(doc)
    db.flush()

    draft_models = []
    for item in extracted_items:
        d = MenuPdfDraftItem(
            document_id=doc.id,
            menu_type=mt,
            category_name=item["category_name"],
            item_name=item["item_name"],
            size_qty=item.get("size_qty"),
            price=item.get("price"),
            is_veg=bool(item.get("is_veg", False)),
            needs_review=bool(item.get("needs_review", False)),
            review_reason=item.get("review_reason"),
            is_included=bool(item.get("is_included", True)),
            page_number=item.get("page_number", 1),
            raw_line=item.get("raw_line"),
        )
        db.add(d)
        draft_models.append(d)

    db.commit()
    db.refresh(doc)

    needs_review_count = sum(1 for d in draft_models if d.needs_review)
    categories = sorted({d.category_name for d in draft_models})

    return {
        "success": True,
        "document": _serialize_doc(doc, 0),
        "stats": {
            "total_extracted": len(draft_models),
            "needs_review": needs_review_count,
            "categories_count": len(categories),
            "categories": categories,
        },
        "drafts": [_serialize_draft(d) for d in draft_models],
    }


@router.get("/drafts/{menu_type}")
def get_latest_drafts(menu_type: str, db: Session = Depends(get_db)):
    mt = _normalize_menu_type(menu_type)
    doc = (
        db.query(MenuPdfDocument)
        .filter(MenuPdfDocument.menu_type == mt)
        .order_by(MenuPdfDocument.uploaded_at.desc())
        .first()
    )
    if not doc:
        return {"document": None, "drafts": [], "stats": {"total_extracted": 0, "needs_review": 0}}

    drafts = (
        db.query(MenuPdfDraftItem)
        .filter(MenuPdfDraftItem.document_id == doc.id)
        .order_by(MenuPdfDraftItem.page_number.asc(), MenuPdfDraftItem.category_name.asc(), MenuPdfDraftItem.item_name.asc())
        .all()
    )
    return {
        "document": _serialize_doc(doc, 0),
        "drafts": [_serialize_draft(d) for d in drafts],
        "stats": {
            "total_extracted": len(drafts),
            "needs_review": sum(1 for d in drafts if d.needs_review),
            "included": sum(1 for d in drafts if d.is_included),
        },
    }


@router.post("/drafts/{menu_type}/items")
def add_draft_item(menu_type: str, payload: DraftItemCreateRequest, db: Session = Depends(get_db)):
    mt = _normalize_menu_type(menu_type)
    doc = (
        db.query(MenuPdfDocument)
        .filter(MenuPdfDocument.menu_type == mt)
        .order_by(MenuPdfDocument.uploaded_at.desc())
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail=f"Upload a {mt.title()} Menu PDF first before adding draft items.")

    d = MenuPdfDraftItem(
        document_id=doc.id,
        menu_type=mt,
        category_name=payload.category_name.strip(),
        item_name=payload.item_name.strip(),
        size_qty=payload.size_qty.strip() if payload.size_qty else None,
        price=payload.price,
        is_veg=payload.is_veg,
        needs_review=False,
        review_reason=None,
        is_included=payload.is_included,
        page_number=1,
        raw_line="MANUAL_ADMIN_ENTRY",
    )
    db.add(d)
    db.commit()
    db.refresh(d)
    return {"success": True, "item": _serialize_draft(d)}


@router.put("/drafts/items/{draft_item_id}")
def update_draft_item(draft_item_id: str, payload: DraftItemUpdateRequest, db: Session = Depends(get_db)):
    d = db.query(MenuPdfDraftItem).filter(MenuPdfDraftItem.id == draft_item_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Draft item not found.")

    if payload.category_name is not None:
        d.category_name = payload.category_name.strip()
    if payload.item_name is not None:
        d.item_name = payload.item_name.strip()
    if payload.size_qty is not None:
        d.size_qty = payload.size_qty.strip() or None
    if payload.price is not None:
        d.price = payload.price
    if payload.is_veg is not None:
        d.is_veg = payload.is_veg
    if payload.is_included is not None:
        d.is_included = payload.is_included
    if payload.needs_review is not None:
        d.needs_review = payload.needs_review
        if not payload.needs_review:
            d.review_reason = None

    db.commit()
    db.refresh(d)
    return {"success": True, "item": _serialize_draft(d)}


@router.delete("/drafts/items/{draft_item_id}")
def delete_draft_item(draft_item_id: str, db: Session = Depends(get_db)):
    d = db.query(MenuPdfDraftItem).filter(MenuPdfDraftItem.id == draft_item_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Draft item not found.")
    db.delete(d)
    db.commit()
    return {"success": True}


@router.post("/publish/{menu_type}")
def publish_menu_type_pdf(
    menu_type: str,
    document_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    mt = _normalize_menu_type(menu_type)
    if document_id:
        doc = db.query(MenuPdfDocument).filter(MenuPdfDocument.id == document_id, MenuPdfDocument.menu_type == mt).first()
    else:
        doc = (
            db.query(MenuPdfDocument)
            .filter(MenuPdfDocument.menu_type == mt)
            .order_by(MenuPdfDocument.uploaded_at.desc())
            .first()
        )
    if not doc:
        raise HTTPException(status_code=404, detail=f"No uploaded {mt.title()} Menu PDF found to publish.")

    try:
        summary = publish_pdf_drafts_to_menu(db, doc.id)
    except ValueError as ex:
        raise HTTPException(status_code=400, detail=str(ex))

    return {
        "success": True,
        "message": f"Official {mt.title()} Menu published to live customer catalogue.",
        **summary,
    }


@router.post("/deactivate-legacy/{menu_type}")
def deactivate_legacy_menu(menu_type: str, db: Session = Depends(get_db)):
    mt = _normalize_menu_type(menu_type)
    count = deactivate_menu_type_items(db, mt)
    db.commit()
    return {
        "success": True,
        "menu_type": mt,
        "deactivated_items": count,
        "message": f"Deactivated {count} legacy {mt.title()} items while preserving all historical order records.",
    }
