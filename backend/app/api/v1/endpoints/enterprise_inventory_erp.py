"""
PUBLIQ 3.0 — Modules 3, 4, 5 & 6:
Bar Automation (30/60ml Peg & Bottle ml Tracking), Smart Inventory ERP (FIFO/FEFO),
Recipe CRUD & Idempotent Auto-Deduction, and Procurement (Requisitions, Partial GRN, Vendor Payments).
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_staff_role, require_outlet_access
from app.models import (
    LiquorItem, LiquorTransaction, BarPourEvent,
    RawMaterial, StockMovement, InventoryBatch,
    Recipe, RecipeIngredient, RecipeDeductionLog,
    Order, OrderItem, Supplier, PurchaseOrder,
    PurchaseRequisition, GoodsReceiptNote, VendorPayment,
)
from app.services.audit_service import AuditService

router = APIRouter()

INV_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER", "STOREKEEPER", "HEAD_CHEF",
    "EXECUTIVE_CHEF", "FOOD_ADMIN", "BAR_ADMIN", "BARTENDER", "ACCOUNTANT",
]
MANAGER_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER",
]


# ---------------------------------------------------------------------------
# MODULE 3: AUTOMATED BAR INVENTORY (30ml / 60ml / CUSTOM & BOTTLE AUTO-OPEN)
# ---------------------------------------------------------------------------

@router.post("/bar/pour")
def record_bar_pour(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    """
    Idempotent liquor dispense:
    1. Deducts volume_ml from open_bottle_ml.
    2. Automatically opens sealed bottles when open_bottle_ml is insufficient.
    3. Records BarPourEvent + LiquorTransaction.
    """
    liquor_id = payload.get("liquor_item_id")
    idempotency_key = str(payload.get("idempotency_key") or "").strip()
    volume_ml = float(payload.get("volume_ml", 30.0))
    event_type = str(payload.get("event_type", "DISPENSE")).upper()

    if not liquor_id or not idempotency_key or volume_ml <= 0:
        raise HTTPException(status_code=400, detail="liquor_item_id, idempotency_key, and positive volume_ml required.")

    existing = db.query(BarPourEvent).filter(BarPourEvent.idempotency_key == idempotency_key).first()
    if existing:
        return {"status": "duplicate_prevented", "event": existing}

    liquor = db.query(LiquorItem).filter(LiquorItem.id == liquor_id).first()
    if not liquor:
        raise HTTPException(status_code=404, detail="Liquor item not found.")
    require_outlet_access(staff, liquor.outlet_id)

    bottle_size = float(liquor.bottle_volume_ml or 750.0)
    open_ml = float(liquor.open_bottle_remaining_ml or 0.0)
    sealed = int(liquor.total_sealed_bottles or 0)
    bottles_opened = 0

    if event_type == "REVERSAL":
        open_ml += volume_ml
    else:
        total_avail = open_ml + (sealed * bottle_size)
        if total_avail < volume_ml:
            raise HTTPException(status_code=400, detail=f"Insufficient liquor stock for {liquor.brand_name} ({total_avail:.0f}ml available).")
        while open_ml < volume_ml and sealed > 0:
            sealed -= 1
            open_ml += bottle_size
            bottles_opened += 1
        open_ml = round(open_ml - volume_ml, 2)

    liquor.open_bottle_remaining_ml = int(open_ml)
    liquor.total_sealed_bottles = sealed
    liquor.last_reconciled_at = datetime.now(timezone.utc)

    pour = BarPourEvent(
        outlet_id=liquor.outlet_id,
        liquor_item_id=liquor.id,
        order_id=payload.get("order_id"),
        idempotency_key=idempotency_key,
        event_type=event_type,
        volume_ml=volume_ml,
        peg_size_ml=float(payload.get("peg_size_ml", volume_ml)),
        bartender_name=staff.get("name") or payload.get("bartender_name") or "Bartender",
        notes=payload.get("notes"),
    )
    db.add(pour)
    db.add(LiquorTransaction(
        outlet_id=liquor.outlet_id,
        liquor_item_id=liquor.id,
        transaction_type="RESTOCK" if event_type == "REVERSAL" else event_type,
        volume_ml=int(volume_ml),
        order_id=payload.get("order_id"),
        steward_name=staff.get("name") or "Bartender",
        notes=f"{event_type} ({volume_ml}ml), opened {bottles_opened} sealed bottle(s)",
    ))
    db.commit()
    db.refresh(pour)

    return {
        "status": "success",
        "event": pour,
        "bottles_opened": bottles_opened,
        "remaining_open_ml": liquor.open_bottle_remaining_ml,
        "remaining_sealed_bottles": liquor.total_sealed_bottles,
        "remaining_30ml_pegs": int((liquor.open_bottle_remaining_ml + liquor.total_sealed_bottles * bottle_size) // 30),
        "remaining_60ml_pegs": int((liquor.open_bottle_remaining_ml + liquor.total_sealed_bottles * bottle_size) // 60),
    }


@router.get("/bar/analytics")
def get_bar_analytics(
    outlet_id: Optional[str] = None,
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    require_outlet_access(staff, outlet_id)
    lq = db.query(LiquorItem)
    eq = db.query(BarPourEvent)
    if outlet_id:
        lq = lq.filter(LiquorItem.outlet_id == outlet_id)
        eq = eq.filter(BarPourEvent.outlet_id == outlet_id)

    liquors = lq.all()
    events = eq.all()

    total_valuation = 0.0
    low_stock_alerts = []
    for liq in liquors:
        bottle_size = float(liq.bottle_volume_ml or 750.0)
        total_ml = float(liq.open_bottle_remaining_ml or 0.0) + float(liq.total_sealed_bottles or 0) * bottle_size
        bottles_eq = total_ml / bottle_size if bottle_size else 0
        total_valuation += bottles_eq * float(liq.cost_per_bottle or 0.0)
        if liq.total_sealed_bottles <= (liq.min_bottle_reorder or 2):
            low_stock_alerts.append({"brand_name": liq.brand_name, "sealed_bottles": liq.total_sealed_bottles, "open_ml": liq.open_bottle_remaining_ml})

    dispensed_ml = sum(e.volume_ml for e in events if e.event_type == "DISPENSE")
    wastage_ml = sum(e.volume_ml for e in events if e.event_type in ["WASTAGE", "BREAKAGE"])
    complimentary_ml = sum(e.volume_ml for e in events if e.event_type == "COMPLIMENTARY")

    by_brand: Dict[str, float] = {}
    liq_map = {l.id: l for l in liquors}
    for e in events:
        if e.event_type == "DISPENSE" and e.liquor_item_id in liq_map:
            bname = liq_map[e.liquor_item_id].brand_name
            by_brand[bname] = by_brand.get(bname, 0.0) + e.volume_ml

    return {
        "total_liquor_valuation": round(total_valuation, 2),
        "total_dispensed_ml": round(dispensed_ml, 2),
        "total_wastage_ml": round(wastage_ml, 2),
        "total_complimentary_ml": round(complimentary_ml, 2),
        "abnormal_wastage_alert": wastage_ml > (dispensed_ml * 0.1) if dispensed_ml > 0 else wastage_ml > 500,
        "brand_consumption_ml": [{"brand": k, "volume_ml": round(v, 2)} for k, v in sorted(by_brand.items(), key=lambda x: -x[1])],
        "low_stock_alerts": low_stock_alerts,
    }


# ---------------------------------------------------------------------------
# MODULE 4: SMART INVENTORY ERP (FIFO / FEFO BATCHES & EXPIRY ALERTS)
# ---------------------------------------------------------------------------

@router.post("/inventory/batches")
def add_inventory_batch(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    mat_id = payload.get("raw_material_id")
    qty = float(payload.get("quantity", 0.0))
    if not mat_id or qty <= 0:
        raise HTTPException(status_code=400, detail="raw_material_id and positive quantity required.")
    mat = db.query(RawMaterial).filter(RawMaterial.id == mat_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Raw material not found.")
    require_outlet_access(staff, mat.outlet_id)

    exp_dt = None
    if payload.get("expiry_date"):
        exp_dt = datetime.fromisoformat(str(payload["expiry_date"]).replace("Z", "+00:00"))

    batch = InventoryBatch(
        outlet_id=mat.outlet_id,
        raw_material_id=mat.id,
        batch_number=str(payload.get("batch_number") or f"B-{uuid.uuid4().hex[:6].upper()}"),
        quantity_received=qty,
        quantity_remaining=qty,
        unit_cost=float(payload.get("unit_cost", mat.cost_per_unit or 0.0)),
        expiry_date=exp_dt,
    )
    db.add(batch)
    mat.current_stock = round(float(mat.current_stock or 0.0) + qty, 3)
    db.add(StockMovement(
        outlet_id=mat.outlet_id,
        raw_material_id=mat.id,
        movement_type="PURCHASE_RECEIPT",
        quantity=qty,
        unit=mat.unit,
        reason=f"Batch {batch.batch_number} received by {staff.get('name') or 'Storekeeper'}",
    ))
    db.commit()
    db.refresh(batch)
    return batch


@router.get("/inventory/alerts")
def get_inventory_alerts(
    outlet_id: Optional[str] = None,
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    require_outlet_access(staff, outlet_id)
    mq = db.query(RawMaterial)
    bq = db.query(InventoryBatch).filter(InventoryBatch.quantity_remaining > 0, InventoryBatch.expiry_date.isnot(None))
    if outlet_id:
        mq = mq.filter(RawMaterial.outlet_id == outlet_id)
        bq = bq.filter(InventoryBatch.outlet_id == outlet_id)

    low_stock = [
        {"id": m.id, "name": m.name, "current_stock": m.current_stock, "min_reorder_level": m.min_reorder_level, "unit": m.unit}
        for m in mq.all()
        if (m.current_stock or 0) <= (m.min_reorder_level or 0)
    ]
    cutoff = datetime.now(timezone.utc) + timedelta(days=7)
    expiring = []
    for b in bq.all():
        exp = b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date and b.expiry_date.tzinfo is None else b.expiry_date
        if exp and exp <= cutoff:
            expiring.append({"batch_id": b.id, "batch_number": b.batch_number, "raw_material_id": b.raw_material_id, "remaining": b.quantity_remaining, "expiry_date": exp.isoformat()})
    return {"low_stock": low_stock, "expiring_soon": expiring}


def _deduct_material_fefo(db: Session, mat: RawMaterial, qty: float, performer: str, reason: str, allow_negative: bool = False):
    if not allow_negative and float(mat.current_stock or 0.0) < qty:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient stock for {mat.name}: required {qty} {mat.unit}, available {mat.current_stock} {mat.unit}."
        )
    # FEFO: earliest expiry first, then FIFO by received_at
    batches = db.query(InventoryBatch).filter(
        InventoryBatch.raw_material_id == mat.id,
        InventoryBatch.quantity_remaining > 0,
    ).order_by(InventoryBatch.expiry_date.asc().nullslast(), InventoryBatch.received_at.asc()).all()

    rem = qty
    for b in batches:
        if rem <= 0:
            break
        take = min(b.quantity_remaining, rem)
        b.quantity_remaining = round(b.quantity_remaining - take, 3)
        rem = round(rem - take, 3)

    mat.current_stock = round(float(mat.current_stock or 0.0) - qty, 3)
    db.add(StockMovement(
        outlet_id=mat.outlet_id,
        raw_material_id=mat.id,
        movement_type="RECIPE_CONSUMPTION",
        quantity=-qty,
        unit=mat.unit,
        reason=f"{reason} ({performer})",
    ))


# ---------------------------------------------------------------------------
# MODULE 5: RECIPE CRUD & IDEMPOTENT AUTOMATIC STOCK DEDUCTION
# ---------------------------------------------------------------------------

@router.post("/recipes")
def create_recipe(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    menu_item_id = payload.get("menu_item_id")
    ingredients = payload.get("ingredients") or []
    if not menu_item_id or not ingredients:
        raise HTTPException(status_code=400, detail="menu_item_id and ingredients list are required.")

    recipe = db.query(Recipe).filter(Recipe.menu_item_id == menu_item_id).first()
    if recipe:
        db.query(RecipeIngredient).filter(RecipeIngredient.recipe_id == recipe.id).delete()
    else:
        recipe = Recipe(
            outlet_id=payload.get("outlet_id") or "default-outlet",
            menu_item_id=menu_item_id,
        )
        db.add(recipe)
        db.flush()

    recipe.yield_portions = int(payload.get("yield_portions", 1))
    recipe.preparation_instructions = payload.get("instructions")
    total_cost = 0.0
    for ing in ingredients:
        mat = db.query(RawMaterial).filter(RawMaterial.id == ing["raw_material_id"]).first()
        if not mat:
            raise HTTPException(status_code=404, detail=f"RawMaterial {ing['raw_material_id']} not found.")
        qty = float(ing.get("quantity_required") or ing.get("quantity") or 0.0)
        wastage_pct = float(ing.get("wastage_pct", 0.0))
        eff_qty = qty * (1.0 + wastage_pct / 100.0)
        ing_cost = round(eff_qty * float(mat.cost_per_unit or 0.0), 2)
        total_cost += ing_cost
        db.add(RecipeIngredient(
            recipe_id=recipe.id,
            raw_material_id=mat.id,
            item_name=mat.name,
            quantity=round(eff_qty, 4),
            unit=ing.get("unit") or mat.unit,
            cost=ing_cost,
        ))
    recipe.food_cost = round(total_cost, 2)
    db.commit()
    db.refresh(recipe)
    return recipe


@router.delete("/recipes/{recipe_id}")
def delete_recipe(
    recipe_id: str,
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    db.query(RecipeIngredient).filter(RecipeIngredient.recipe_id == recipe.id).delete()
    db.delete(recipe)
    db.commit()
    return {"status": "deleted", "recipe_id": recipe_id}


@router.post("/recipes/auto-deduct/{order_id}")
def auto_deduct_order_recipes(
    order_id: str,
    payload: Dict[str, Any] = Body(default={}),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    """Automatically deduct recipe raw materials for an order exactly once (idempotent)."""
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    allow_negative = bool(payload.get("allow_negative_override", False)) and str(staff.get("role", "")).upper() in MANAGER_ROLES
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id, OrderItem.item_status != "REJECTED").all()
    deducted = []
    skipped = []

    for it in items:
        if not it.item_id:
            continue
        recipe = db.query(Recipe).filter(Recipe.menu_item_id == it.item_id).first()
        if not recipe:
            continue
        idemp_key = f"DEDUCT:{order.id}:{recipe.id}"
        if db.query(RecipeDeductionLog).filter(RecipeDeductionLog.idempotency_key == idemp_key).first():
            skipped.append(recipe.id)
            continue
        ings = db.query(RecipeIngredient).filter(RecipeIngredient.recipe_id == recipe.id).all()
        detail = []
        for ing in ings:
            mat = db.query(RawMaterial).filter(RawMaterial.id == ing.raw_material_id).first()
            if not mat:
                continue
            qty_needed = round(float(ing.quantity) * float(it.quantity or 1), 4)
            _deduct_material_fefo(db, mat, qty_needed, staff.get("name") or "System", f"Order {order.order_number}", allow_negative=allow_negative)
            detail.append({"raw_material_id": mat.id, "name": mat.name, "qty_deducted": qty_needed})
        db.add(RecipeDeductionLog(
            outlet_id=order.outlet_id,
            order_id=order.id,
            recipe_id=recipe.id,
            idempotency_key=idemp_key,
            status="DEDUCTED",
            details_json=detail,
        ))
        deducted.append({"recipe_id": recipe.id, "ingredients": detail})

    db.commit()
    return {"status": "success", "order_id": order.id, "deducted_recipes": deducted, "already_deducted_skipped": skipped}


@router.post("/recipes/reverse/{order_id}")
def reverse_order_recipes(
    order_id: str,
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    logs = db.query(RecipeDeductionLog).filter(
        RecipeDeductionLog.order_id == order_id,
        RecipeDeductionLog.status == "DEDUCTED",
    ).all()
    if not logs:
        return {"status": "nothing_to_reverse", "order_id": order_id}
    for log in logs:
        for d in (log.details_json or []):
            mat = db.query(RawMaterial).filter(RawMaterial.id == d["raw_material_id"]).first()
            if mat:
                qty = float(d["qty_deducted"])
                mat.current_stock = round(float(mat.current_stock or 0.0) + qty, 3)
                db.add(StockMovement(
                    outlet_id=mat.outlet_id,
                    raw_material_id=mat.id,
                    movement_type="RETURN_REVERSAL",
                    quantity=qty,
                    unit=mat.unit,
                    reason=f"Reversed recipe deduction for order {order_id} ({staff.get('name') or 'Manager'})",
                ))
        log.status = "REVERSED"
    db.commit()
    return {"status": "reversed", "reversed_count": len(logs)}


# ---------------------------------------------------------------------------
# MODULE 6: PROCUREMENT ERP (REQUISITIONS, PARTIAL GRN, VENDOR PAYMENTS)
# ---------------------------------------------------------------------------

@router.post("/procurement/requisitions")
def create_requisition(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    items = payload.get("items") or []
    if not items:
        raise HTTPException(status_code=400, detail="Requisition items are required.")
    req = PurchaseRequisition(
        outlet_id=payload.get("outlet_id"),
        requisition_number=f"PR-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
        requested_by=staff.get("name") or "Storekeeper",
        items_json=items,
        estimated_total=round(sum(float(i.get("estimated_cost", 0)) for i in items), 2),
        notes=payload.get("notes"),
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


@router.post("/procurement/requisitions/{req_id}/approve")
def approve_requisition(
    req_id: str,
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    req = db.query(PurchaseRequisition).filter(PurchaseRequisition.id == req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Requisition not found.")
    req.status = "APPROVED"
    req.approved_by = staff.get("name") or "Manager"
    db.commit()
    db.refresh(req)
    return req


@router.post("/procurement/purchase-orders/{po_id}/grn")
def receive_po_grn(
    po_id: str,
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    """Partial or full Goods Receipt Note (GRN) with automatic batch & stock update."""
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase Order not found.")

    received_items = payload.get("items") or []
    if not received_items:
        raise HTTPException(status_code=400, detail="Received items list is required.")

    is_partial = bool(payload.get("is_partial", False))
    for item in received_items:
        mat = db.query(RawMaterial).filter(RawMaterial.id == item["raw_material_id"]).first()
        if not mat:
            raise HTTPException(status_code=404, detail=f"RawMaterial {item['raw_material_id']} not found.")
        qty = float(item["quantity_received"])
        unit_cost = float(item.get("unit_cost", mat.cost_per_unit or 0.0))
        exp_dt = None
        if item.get("expiry_date"):
            exp_dt = datetime.fromisoformat(str(item["expiry_date"]).replace("Z", "+00:00"))
        db.add(InventoryBatch(
            outlet_id=po.outlet_id,
            raw_material_id=mat.id,
            batch_number=str(item.get("batch_number") or f"GRN-{uuid.uuid4().hex[:5].upper()}"),
            quantity_received=qty,
            quantity_remaining=qty,
            unit_cost=unit_cost,
            expiry_date=exp_dt,
        ))
        mat.current_stock = round(float(mat.current_stock or 0.0) + qty, 3)
        mat.cost_per_unit = unit_cost
        db.add(StockMovement(
            outlet_id=po.outlet_id,
            raw_material_id=mat.id,
            movement_type="PURCHASE_RECEIPT",
            quantity=qty,
            unit=mat.unit,
            reason=f"GRN for PO {po.po_number} ({staff.get('name') or 'Storekeeper'})",
        ))

    grn = GoodsReceiptNote(
        outlet_id=po.outlet_id,
        po_id=po.id,
        grn_number=f"GRN-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
        received_by=staff.get("name") or "Storekeeper",
        items_json=received_items,
        invoice_number=payload.get("invoice_number"),
        invoice_amount=float(payload.get("invoice_amount", 0.0)),
        is_partial=is_partial,
    )
    db.add(grn)
    po.status = "PARTIALLY_RECEIVED" if is_partial else "RECEIVED"
    if not is_partial:
        po.received_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(grn)
    return grn


@router.post("/procurement/vendor-payments")
def record_vendor_payment(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    supplier_id = payload.get("supplier_id")
    amount = float(payload.get("amount", 0.0))
    if not supplier_id or amount <= 0:
        raise HTTPException(status_code=400, detail="supplier_id and positive amount required.")
    sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found.")
    pay = VendorPayment(
        outlet_id=sup.outlet_id,
        supplier_id=sup.id,
        po_id=payload.get("po_id"),
        amount=round(amount, 2),
        payment_mode=str(payload.get("payment_mode", "BANK_TRANSFER")).upper(),
        reference_number=payload.get("reference_number"),
        paid_by=staff.get("name") or "Accountant",
    )
    db.add(pay)
    db.commit()
    db.refresh(pay)
    return pay


@router.get("/procurement/suppliers/{supplier_id}/ledger")
def get_supplier_ledger(
    supplier_id: str,
    staff: dict = Depends(require_staff_role(INV_ROLES)),
    db: Session = Depends(get_db),
):
    sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found.")
    pos = db.query(PurchaseOrder).filter(PurchaseOrder.supplier_id == supplier_id).all()
    payments = db.query(VendorPayment).filter(VendorPayment.supplier_id == supplier_id).all()
    billed = round(sum(float(p.total_amount or 0.0) for p in pos if p.status in ["RECEIVED", "PARTIALLY_RECEIVED"]), 2)
    paid = round(sum(float(p.amount or 0.0) for p in payments), 2)
    return {
        "supplier_id": sup.id,
        "supplier_name": sup.name,
        "total_billed": billed,
        "total_paid": paid,
        "outstanding_balance": round(billed - paid, 2),
        "purchase_orders_count": len(pos),
        "payments_count": len(payments),
    }
