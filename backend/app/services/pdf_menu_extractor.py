import os
import re
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple
from collections import defaultdict

import pymupdf
from sqlalchemy.orm import Session

from app.models import (
    MenuCategory,
    MenuItem,
    MenuVariant,
    MenuPdfDocument,
    MenuPdfDraftItem,
)

KNOWN_BAR_CATEGORIES = {
    "BEER",
    "BRANDY",
    "GIN",
    "LIQUEUR",
    "RUM",
    "TEQUILA",
    "VODKA",
    "WHISKY",
    "WHISKEY",
    "RTD",
    "WINE",
    "COCKTAILS",
    "MOCKTAILS",
    "DRAUGHT",
    "SCOTCH",
    "SINGLE MALT",
    "COGNAC",
    "SHOTS",
    "BEVERAGES",
    "SOFT DRINKS",
}

HEADER_NOISE = {"QTY", "AMOUNT", "PRICE", "ITEM", "ITEM NAME", "MENU", "PUBLIQ", "BAR & RESTAURANT"}

SIZE_PATTERN = re.compile(
    r"^(\d+(?:\.\d+)?\s*(?:ml|ML|l|L|ltr|LTR|gm|GM|g|G|kg|KG|pc|PC|pcs|PCS)(?:\s+[A-Za-z]+)?|"
    r"(?:FULL|HALF|QUARTER|REGULAR|LARGE|MEDIUM|SMALL|SINGLE|DOUBLE|PINT|PITCHER|GLASS|BOTTLE|CAN|PEG|30ML|60ML|90ML|180ML|330ML|375ML|500ML|650ML|700ML|750ML|1000ML))$",
    re.IGNORECASE,
)

PRICE_PATTERN = re.compile(r"^(?:₹|Rs\.?|INR)?\s*(\d+(?:\.\d{1,2})?)\s*$", re.IGNORECASE)
INLINE_PRICE_PATTERN = re.compile(r"^(?P<name>.+?)\s+(?:₹|Rs\.?|INR)?\s*(?P<price>\d+(?:\.\d{1,2})?)\s*$", re.IGNORECASE)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "item"


def _format_category_title(raw_cat: str) -> str:
    cleaned = " ".join(raw_cat.strip().split())
    if cleaned.upper() == "RTD":
        return "RTD (Ready to Drink)"
    return cleaned.title()


def _is_category_header(line: str, next_line: Optional[str], next_next_line: Optional[str]) -> bool:
    upper = line.strip().upper()
    if not upper or upper in HEADER_NOISE:
        return False
    if upper in KNOWN_BAR_CATEGORIES:
        return True
    # If next line is QTY or next_next_line is AMOUNT, this is a table section header
    if next_line and next_line.strip().upper() in {"QTY", "SIZE"}:
        return True
    # Short all-caps heading (not matching size or price) when not followed by a size+price triplet
    if (
        len(upper) <= 32
        and upper.replace("&", "").replace(" ", "").isalpha()
        and upper == line.strip()
        and not SIZE_PATTERN.match(line.strip())
        and not PRICE_PATTERN.match(line.strip())
        and not (next_line and SIZE_PATTERN.match(next_line.strip()) and next_next_line and PRICE_PATTERN.match(next_next_line.strip()))
    ):
        return True
    return False


DUAL_PRICE_PATTERN = re.compile(r"^(\d+(?:\.\d{1,2})?)\s*/\s*(\d+(?:\.\d{1,2})?)$")

FOOD_BOILERPLATE_PREFIXES = (
    "BAR & FAMILY RESTAURANT",
    "NOTE :",
    "NOTE:",
    "PLEASE INFORM",
    "!!!",
    "OUTSIDE",
    "FOOD AND LIQUEURS",
    "ARE NOT ALLOWED",
    "~|",
    "WELCOME",
    "VISIT AGAIN",
    "¨Á",
    "ZSÀ",
    "¥À",
)


def _infer_is_veg(category_name: str, item_name: str) -> bool:
    cat_u = category_name.upper()
    item_u = item_name.upper()
    non_veg_words = ("CHICKEN", "CKN", "MUTTON", "EGG", "FISH", "PRAWNS", "MEAT", "KALMI", "TANDOORI", "BANGDA", "ANJAL", "POMFRET", "BOTI", "LEG SOUP", "MURGH")
    if any(w in item_u for w in non_veg_words):
        return False
    if any(k in cat_u for k in ("VEG MAIN", "VEG STARTER", "ORIENTAL VEG", "ASSORTED BREADS", "DESSERT", "BEVERAGES", "MOCKTAIL", "SOUP")):
        return True
    if "LITE BITES" in cat_u:
        return "EGG" not in item_u
    if "PANEER" in item_u or "MUSHROOM" in item_u or "NEER DOSA" in item_u or "VEG" in item_u or "RICE" in item_u or "CHAPATI" in item_u or "RAGI BALL" in item_u:
        return True
    return False


def _extract_two_column_food_page(page, page_num: int) -> Optional[List[Dict]]:
    """
    Extracts items from a two-column menu PDF page by pairing item names and prices
    on the same horizontal baseline (y coordinate) within each column.
    Returns None if the page does not match a two-column PRICE layout.
    """
    mid_x = page.rect.width * 0.5
    blocks = page.get_text("dict").get("blocks", [])
    raw_lines = []
    for b in blocks:
        for ln in b.get("lines", []):
            txt = " ".join("".join(sp.get("text", "") for sp in ln.get("spans", [])).split()).strip()
            if not txt:
                continue
            x0, y0, x1, _ = ln["bbox"]
            raw_lines.append((y0, x0, x1, txt))

    price_headers = [ln for ln in raw_lines if ln[3].upper() == "PRICE"]
    has_left_price = any(ln[1] < mid_x for ln in price_headers)
    has_right_price = any(ln[1] >= mid_x for ln in price_headers)
    if not (has_left_price and has_right_price):
        return None

    extracted: List[Dict] = []
    seen_keys = set()

    for col_idx in (0, 1):
        col_lines = [
            ln for ln in raw_lines
            if (ln[1] < mid_x if col_idx == 0 else ln[1] >= mid_x)
        ]
        # Filter boilerplate
        filtered = []
        for y0, x0, x1, txt in col_lines:
            up = txt.upper()
            if any(up.startswith(pref) or txt.startswith(pref) for pref in FOOD_BOILERPLATE_PREFIXES):
                continue
            filtered.append((y0, x0, x1, txt))

        # Separate into rows by y0 proximity (~4.5pt)
        filtered.sort(key=lambda t: (t[0], t[1]))
        rows: List[List[Tuple[float, float, float, str]]] = []
        for item in filtered:
            if rows and abs(item[0] - rows[-1][0][0]) <= 4.5:
                rows[-1].append(item)
            else:
                rows.append([item])

        current_category = "Food Menu"
        for row in rows:
            row.sort(key=lambda t: t[1])
            texts = [r[3] for r in row]
            if len(texts) >= 2 and texts[-1].upper() == "PRICE":
                cat_title = " ".join(texts[:-1]).strip()
                if cat_title:
                    current_category = _format_category_title(cat_title)
                continue

            if len(texts) == 1:
                only = texts[0]
                up = only.upper()
                if up == "PRICE":
                    continue
                # Standalone category header if all-caps and not a dish/price
                if (
                    up == only
                    and not PRICE_PATTERN.match(only)
                    and not DUAL_PRICE_PATTERN.match(only)
                    and up != "APS"
                    and len(only) <= 36
                    and any(k in up for k in ("SOUP", "BITES", "STARTER", "BREAD", "MAIN COURSE", "CUISINE", "NATI", "MOCKTAIL", "COCKTAIL", "ICED TEA", "SHOOTER", "DESSERT", "BEVERAGE"))
                ):
                    current_category = _format_category_title(only)
                continue

            # Row has name + price (or dual price / APS)
            price_tok = texts[-1].strip()
            name_tok = " ".join(texts[:-1]).strip()
            if not name_tok or name_tok.upper() == "PRICE":
                continue

            dual_m = DUAL_PRICE_PATTERN.match(price_tok)
            single_m = PRICE_PATTERN.match(price_tok)

            if dual_m:
                p1, p2 = float(dual_m.group(1)), float(dual_m.group(2))
                if "SOUP" in current_category.upper():
                    labels = [("Veg", p1, True), ("Non-Veg / Chicken", p2, False)]
                else:
                    is_v = _infer_is_veg(current_category, name_tok)
                    labels = [("Half", p1, is_v), ("Full", p2, is_v)]
                for lbl, pval, is_v in labels:
                    key = (current_category, name_tok, lbl)
                    if key in seen_keys:
                        continue
                    seen_keys.add(key)
                    extracted.append({
                        "category_name": current_category,
                        "item_name": name_tok,
                        "size_qty": lbl,
                        "price": pval,
                        "is_veg": is_v,
                        "needs_review": False,
                        "review_reason": None,
                        "is_included": True,
                        "page_number": page_num,
                        "raw_line": f"{name_tok} | {price_tok} ({lbl})",
                    })
            elif single_m:
                pval = float(single_m.group(1))
                key = (current_category, name_tok, None)
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                extracted.append({
                    "category_name": current_category,
                    "item_name": name_tok,
                    "size_qty": None,
                    "price": pval,
                    "is_veg": _infer_is_veg(current_category, name_tok),
                    "needs_review": False,
                    "review_reason": None,
                    "is_included": True,
                    "page_number": page_num,
                    "raw_line": f"{name_tok} | {price_tok}",
                })
            elif price_tok.upper() == "APS":
                key = (current_category, name_tok, "APS")
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                extracted.append({
                    "category_name": current_category,
                    "item_name": name_tok,
                    "size_qty": "APS (Seasonal)",
                    "price": None,
                    "is_veg": False,
                    "needs_review": True,
                    "review_reason": "Printed as APS (As Per Size / Market Price) in PDF. Set price to include.",
                    "is_included": False,
                    "page_number": page_num,
                    "raw_line": f"{name_tok} | APS",
                })

    return extracted


def extract_menu_items_from_pdf(pdf_path: str, menu_type: str) -> Tuple[int, List[Dict]]:
    """
    Extracts structured menu items from a Food or Bar PDF using PyMuPDF.
    Supports two-column Food PDFs, 3-line tabular Bar PDFs, and inline price menus.
    Flags ambiguous or unreadable lines with needs_review=True.
    """
    if not os.path.exists(pdf_path):
        raise FileNotFoundError(f"PDF file not found: {pdf_path}")

    doc = pymupdf.open(pdf_path)
    page_count = len(doc)
    extracted: List[Dict] = []

    current_category = "Bar Menu" if menu_type.upper() == "BAR" else "Food Menu"

    for page_idx in range(page_count):
        page_num = page_idx + 1
        two_col_items = _extract_two_column_food_page(doc[page_idx], page_num)
        if two_col_items is not None:
            extracted.extend(two_col_items)
            continue

        raw_text = doc[page_idx].get_text("text") or ""
        lines = [" ".join(ln.split()) for ln in raw_text.splitlines()]
        lines = [ln for ln in lines if ln]

        if not lines:
            continue

        i = 0
        while i < len(lines):
            line = lines[i]
            upper = line.upper()

            if upper in HEADER_NOISE or re.match(r"^PAGE\s+\d+", upper):
                i += 1
                continue

            next_line = lines[i + 1] if i + 1 < len(lines) else None
            next_next_line = lines[i + 2] if i + 2 < len(lines) else None

            # 1. Category header detection
            if _is_category_header(line, next_line, next_next_line):
                current_category = _format_category_title(line)
                i += 1
                continue

            # 2. 3-line triplet: Item Name -> Size/QTY -> Price
            if next_line and next_next_line:
                size_match = SIZE_PATTERN.match(next_line)
                price_match = PRICE_PATTERN.match(next_next_line)
                if size_match and price_match:
                    extracted.append({
                        "category_name": current_category,
                        "item_name": line,
                        "size_qty": next_line,
                        "price": float(price_match.group(1)),
                        "is_veg": False if menu_type.upper() == "BAR" else False,
                        "needs_review": False,
                        "review_reason": None,
                        "is_included": True,
                        "page_number": page_num,
                        "raw_line": f"{line} | {next_line} | {next_next_line}",
                    })
                    i += 3
                    continue

            # 3. 2-line pair: Item Name -> Price (no size column)
            if next_line and PRICE_PATTERN.match(next_line) and not SIZE_PATTERN.match(line):
                price_val = float(PRICE_PATTERN.match(next_line).group(1))
                extracted.append({
                    "category_name": current_category,
                    "item_name": line,
                    "size_qty": None,
                    "price": price_val,
                    "is_veg": False,
                    "needs_review": False,
                    "review_reason": None,
                    "is_included": True,
                    "page_number": page_num,
                    "raw_line": f"{line} | {next_line}",
                })
                i += 2
                continue

            # 4. Single-line inline price: "Paneer Butter Masala 320" or "Paneer Butter Masala ₹320"
            inline_match = INLINE_PRICE_PATTERN.match(line)
            if inline_match and not PRICE_PATTERN.match(line) and not SIZE_PATTERN.match(line):
                item_part = inline_match.group("name").strip(" -–—:|•")
                price_val = float(inline_match.group("price"))
                if len(item_part) >= 2 and not item_part.isdigit():
                    extracted.append({
                        "category_name": current_category,
                        "item_name": item_part,
                        "size_qty": None,
                        "price": price_val,
                        "is_veg": False,
                        "needs_review": False,
                        "review_reason": None,
                        "is_included": True,
                        "page_number": page_num,
                        "raw_line": line,
                    })
                    i += 1
                    continue

            # 5. Flag ambiguous lines on non-cover pages for admin review
            if page_num > 1 or len(lines) > 3:
                extracted.append({
                    "category_name": current_category,
                    "item_name": line,
                    "size_qty": None,
                    "price": None,
                    "is_veg": False,
                    "needs_review": True,
                    "review_reason": "Could not automatically determine exact price or size. Please verify or exclude.",
                    "is_included": False,
                    "page_number": page_num,
                    "raw_line": line,
                })
            i += 1

    doc.close()
    return page_count, extracted


def deactivate_menu_type_items(db: Session, menu_type: str) -> int:
    """
    Safely deactivates existing customer-facing categories and items for the given menu_type
    WITHOUT deleting rows, preserving all historical Order, OrderItem, and PosBill records.
    """
    norm_type = menu_type.upper()
    is_alc = norm_type == "BAR"

    cats = db.query(MenuCategory).filter(
        (MenuCategory.menu_type == norm_type) | (MenuCategory.is_alcohol == is_alc)
    ).all()
    for cat in cats:
        cat.is_active = False

    items = db.query(MenuItem).filter(
        (MenuItem.menu_type == norm_type) | (MenuItem.is_alcohol == is_alc)
    ).all()
    deactivated = 0
    for item in items:
        if item.is_available:
            deactivated += 1
        item.is_available = False

    return deactivated


def publish_pdf_drafts_to_menu(db: Session, document_id: str) -> Dict:
    """
    Publishes all included draft items of a MenuPdfDocument into active MenuCategory,
    MenuItem, and MenuVariant rows, replacing the active customer catalogue for that
    menu_type while preserving all historical order records.
    """
    document = db.query(MenuPdfDocument).filter(MenuPdfDocument.id == document_id).first()
    if not document:
        raise ValueError("Menu PDF document not found.")

    menu_type = document.menu_type.upper()
    is_alcohol = menu_type == "BAR"
    kitchen_station = "BAR" if is_alcohol else "MAIN_KITCHEN"

    drafts = (
        db.query(MenuPdfDraftItem)
        .filter(
            MenuPdfDraftItem.document_id == document.id,
            MenuPdfDraftItem.is_included == True,
        )
        .all()
    )

    valid_drafts = [d for d in drafts if d.price is not None and d.price >= 0 and d.item_name.strip()]
    if not valid_drafts:
        raise ValueError("No valid included items with prices found to publish.")

    # Mark older PDF documents of same type inactive, activate this one
    other_docs = db.query(MenuPdfDocument).filter(MenuPdfDocument.menu_type == menu_type).all()
    for d in other_docs:
        d.is_active = (d.id == document.id)
    document.published_at = datetime.now(timezone.utc)

    # Deactivate old active categories & items for this menu_type safely
    deactivate_menu_type_items(db, menu_type)
    db.flush()

    # Group by category -> item_name -> list of (size_qty, price, is_veg)
    grouped = defaultdict(lambda: defaultdict(list))
    category_order: List[str] = []
    for d in valid_drafts:
        cat_name = d.category_name.strip() or ("Bar Menu" if is_alcohol else "Food Menu")
        if cat_name not in category_order:
            category_order.append(cat_name)
        grouped[cat_name][d.item_name.strip()].append(d)

    created_categories = 0
    created_items = 0
    created_variants = 0

    for idx, cat_name in enumerate(category_order, start=1):
        cat_slug = f"{menu_type.lower()}-{_slugify(cat_name)}"
        category = db.query(MenuCategory).filter(MenuCategory.slug == cat_slug).first()
        if not category:
            category = MenuCategory(
                name=cat_name,
                slug=cat_slug,
                description=f"Official PUBLIQ {menu_type.title()} Menu — {cat_name}",
                display_order=idx if is_alcohol else idx,
                image_url=None,
                is_alcohol=is_alcohol,
                menu_type=menu_type,
                is_active=True,
            )
            db.add(category)
            db.flush()
            created_categories += 1
        else:
            category.name = cat_name
            category.display_order = idx
            category.image_url = None
            category.is_alcohol = is_alcohol
            category.menu_type = menu_type
            category.is_active = True

        for item_name, variants_list in grouped[cat_name].items():
            # Sort variants by price ascending so base_price is the lowest/entry price
            variants_sorted = sorted(variants_list, key=lambda x: float(x.price or 0))
            base_price = float(variants_sorted[0].price or 0)
            first_size = variants_sorted[0].size_qty or "Standard"
            is_veg = any(bool(v.is_veg) for v in variants_sorted)

            item_slug = f"{menu_type.lower()}-{_slugify(cat_name)}-{_slugify(item_name)}"
            menu_item = db.query(MenuItem).filter(MenuItem.slug == item_slug).first()
            if not menu_item:
                menu_item = MenuItem(
                    category_id=category.id,
                    name=item_name,
                    slug=item_slug,
                    description=None,
                    base_price=base_price,
                    is_veg=is_veg,
                    is_alcohol=is_alcohol,
                    menu_type=menu_type,
                    serving_size=first_size,
                    is_bestseller=False,
                    is_signature=False,
                    preparation_time_minutes=5 if is_alcohol else 18,
                    image_url=None,
                    is_available=True,
                    kitchen_station=kitchen_station,
                )
                db.add(menu_item)
                db.flush()
                created_items += 1
            else:
                menu_item.category_id = category.id
                menu_item.name = item_name
                menu_item.base_price = base_price
                menu_item.is_veg = is_veg
                menu_item.is_alcohol = is_alcohol
                menu_item.menu_type = menu_type
                menu_item.serving_size = first_size
                menu_item.image_url = None
                menu_item.is_available = True
                menu_item.kitchen_station = kitchen_station
                created_items += 1

            # Sync variants cleanly: update existing by name or add new, avoid deleting referenced variants
            existing_variants = {v.name: v for v in menu_item.variants}
            seen_variant_names = set()
            for v_idx, v_draft in enumerate(variants_sorted):
                v_name = (v_draft.size_qty or "Standard").strip()
                if v_name in seen_variant_names:
                    continue
                seen_variant_names.add(v_name)
                v_price = float(v_draft.price or 0)
                delta = round(v_price - base_price, 2)
                if v_name in existing_variants:
                    ev = existing_variants[v_name]
                    ev.price_delta = delta
                    ev.is_default = (v_idx == 0)
                else:
                    nv = MenuVariant(
                        item_id=menu_item.id,
                        name=v_name,
                        price_delta=delta,
                        is_default=(v_idx == 0),
                    )
                    db.add(nv)
                created_variants += 1

    db.commit()
    return {
        "document_id": document.id,
        "menu_type": menu_type,
        "categories_published": created_categories if created_categories else len(category_order),
        "items_published": created_items,
        "variants_published": created_variants,
    }


def bootstrap_official_pdf_menus(db: Session) -> None:
    """
    Ensures the official Bar Menu PDF is published and legacy sample Food/Bar items
    are deactivated on startup without deleting historical order records.
    """
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../"))
    bar_pdf_path = os.path.join(base_dir, "uploads", "menus", "publiq-bar-menu.pdf")

    active_bar = (
        db.query(MenuPdfDocument)
        .filter(MenuPdfDocument.menu_type == "BAR", MenuPdfDocument.is_active == True)
        .first()
    )
    if not active_bar and os.path.exists(bar_pdf_path):
        page_count, extracted_items = extract_menu_items_from_pdf(bar_pdf_path, "BAR")
        doc = MenuPdfDocument(
            menu_type="BAR",
            original_filename="PUBLIQ_Menu 2.pdf",
            stored_filename="publiq-bar-menu.pdf",
            file_path=bar_pdf_path,
            file_size_bytes=os.path.getsize(bar_pdf_path),
            page_count=page_count,
            is_active=False,
            uploaded_by="System Bootstrap",
        )
        db.add(doc)
        db.flush()
        for item in extracted_items:
            db.add(
                MenuPdfDraftItem(
                    document_id=doc.id,
                    menu_type="BAR",
                    category_name=item["category_name"],
                    item_name=item["item_name"],
                    size_qty=item.get("size_qty"),
                    price=item.get("price"),
                    is_veg=False,
                    needs_review=bool(item.get("needs_review", False)),
                    review_reason=item.get("review_reason"),
                    is_included=bool(item.get("is_included", True)),
                    page_number=item.get("page_number", 1),
                    raw_line=item.get("raw_line"),
                )
            )
        db.flush()
        publish_pdf_drafts_to_menu(db, doc.id)

    active_food = (
        db.query(MenuPdfDocument)
        .filter(MenuPdfDocument.menu_type == "FOOD", MenuPdfDocument.is_active == True)
        .first()
    )
    food_pdf_path = os.path.join(base_dir, "uploads", "menus", "publiq-food-menu.pdf")
    if not active_food and os.path.exists(food_pdf_path):
        page_count, extracted_items = extract_menu_items_from_pdf(food_pdf_path, "FOOD")
        doc = MenuPdfDocument(
            menu_type="FOOD",
            original_filename="PUBLIQ_Menu 2.pdf",
            stored_filename="publiq-food-menu.pdf",
            file_path=food_pdf_path,
            file_size_bytes=os.path.getsize(food_pdf_path),
            page_count=page_count,
            is_active=False,
            uploaded_by="System Bootstrap",
        )
        db.add(doc)
        db.flush()
        for item in extracted_items:
            db.add(
                MenuPdfDraftItem(
                    document_id=doc.id,
                    menu_type="FOOD",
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
            )
        db.flush()
        publish_pdf_drafts_to_menu(db, doc.id)
    elif not active_food:
        deactivate_menu_type_items(db, "FOOD")
        db.commit()

