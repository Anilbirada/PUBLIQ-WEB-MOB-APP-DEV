"""
PUBLIQ 3.0 — Module 1 (Advanced Restaurant POS) & Module 2 (Kitchen Stations & Printers)
"""

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_staff_role, require_outlet_access
from app.models import (
    Order, OrderItem, PosBill, RestaurantTable,
    TaxConfiguration, CouponCode, HeldBill, PaymentTransaction, BillRefund,
    KitchenStation, PrinterDevice, PrintJobLog,
)
from app.services.audit_service import AuditService

router = APIRouter()

STAFF_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER", "CASHIER", "WAITER", "CAPTAIN",
]
MANAGER_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER",
]
KITCHEN_ROLES = STAFF_ROLES + ["HEAD_CHEF", "EXECUTIVE_CHEF", "FOOD_ADMIN", "KITCHEN_STAFF", "BAR_ADMIN", "BARTENDER"]

DEFAULT_STATIONS = [
    ("MAIN_KITCHEN", "Main Kitchen", "FOOD", 18),
    ("TANDOOR", "Tandoor", "FOOD", 20),
    ("CHINESE", "Chinese Kitchen", "FOOD", 15),
    ("CONTINENTAL", "Continental Kitchen", "FOOD", 18),
    ("DESSERT", "Dessert Section", "FOOD", 10),
    ("BAKERY", "Bakery", "FOOD", 12),
    ("BEVERAGE", "Beverage Preparation", "BEVERAGE", 8),
]


# ---------------------------------------------------------------------------
# MODULE 1: TAX CONFIG, COUPONS, HELD BILLS, SPLIT/PARTIAL PAYMENTS, REFUNDS
# ---------------------------------------------------------------------------

@router.get("/pos/tax-config")
def list_tax_configs(
    outlet_id: Optional[str] = None,
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    require_outlet_access(staff, outlet_id)
    q = db.query(TaxConfiguration).filter(TaxConfiguration.is_active == True)
    if outlet_id:
        q = q.filter((TaxConfiguration.outlet_id == outlet_id) | (TaxConfiguration.outlet_id.is_(None)))
    configs = q.all()
    if not configs:
        default_cfg = TaxConfiguration(
            outlet_id=outlet_id,
            name="Standard Restaurant GST (5%)",
            tax_type="GST",
            cgst_rate=2.5,
            sgst_rate=2.5,
            igst_rate=0.0,
            service_charge_rate=0.0,
        )
        db.add(default_cfg)
        db.commit()
        db.refresh(default_cfg)
        configs = [default_cfg]
    return configs


@router.post("/pos/tax-config")
def create_tax_config(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    outlet_id = payload.get("outlet_id")
    require_outlet_access(staff, outlet_id)
    cfg = TaxConfiguration(
        outlet_id=outlet_id,
        name=str(payload.get("name", "Custom Tax Rule")).strip(),
        tax_type=str(payload.get("tax_type", "GST")).upper(),
        cgst_rate=float(payload.get("cgst_rate", 2.5)),
        sgst_rate=float(payload.get("sgst_rate", 2.5)),
        igst_rate=float(payload.get("igst_rate", 0.0)),
        service_charge_rate=float(payload.get("service_charge_rate", 0.0)),
        gstin=payload.get("gstin"),
    )
    db.add(cfg)
    db.commit()
    db.refresh(cfg)
    return cfg


@router.get("/pos/coupons")
def list_coupons(
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(CouponCode).order_by(CouponCode.created_at.desc()).all()


@router.post("/pos/coupons")
def create_coupon(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    code = str(payload.get("code", "")).strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Coupon code is required.")
    if db.query(CouponCode).filter(CouponCode.code == code).first():
        raise HTTPException(status_code=400, detail=f"Coupon '{code}' already exists.")
    coupon = CouponCode(
        outlet_id=payload.get("outlet_id"),
        code=code,
        description=payload.get("description"),
        discount_type=str(payload.get("discount_type", "PERCENT")).upper(),
        discount_value=float(payload.get("discount_value", 10.0)),
        min_order_amount=float(payload.get("min_order_amount", 0.0)),
        max_discount_amount=payload.get("max_discount_amount"),
        usage_limit=int(payload.get("usage_limit", 1000)),
    )
    db.add(coupon)
    db.commit()
    db.refresh(coupon)
    return coupon


@router.post("/pos/coupons/validate")
def validate_coupon(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    code = str(payload.get("code", "")).strip().upper()
    order_amount = float(payload.get("order_amount", 0.0))
    coupon = db.query(CouponCode).filter(CouponCode.code == code, CouponCode.is_active == True).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Invalid or inactive coupon code.")
    if coupon.times_used >= coupon.usage_limit:
        raise HTTPException(status_code=400, detail="Coupon usage limit exhausted.")
    if order_amount < coupon.min_order_amount:
        raise HTTPException(status_code=400, detail=f"Minimum order amount ₹{coupon.min_order_amount} required.")
    if coupon.discount_type == "FLAT":
        discount = min(coupon.discount_value, order_amount)
    else:
        discount = round(order_amount * (coupon.discount_value / 100.0), 2)
        if coupon.max_discount_amount is not None:
            discount = min(discount, float(coupon.max_discount_amount))
    return {"valid": True, "code": coupon.code, "discount_amount": round(discount, 2)}


@router.post("/pos/bills/hold")
def hold_bill(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    items = payload.get("items") or []
    if not items:
        raise HTTPException(status_code=400, detail="Cannot hold an empty bill.")
    subtotal = round(sum(float(i.get("unit_price", 0)) * int(i.get("quantity", 1)) for i in items), 2)
    held = HeldBill(
        outlet_id=payload.get("outlet_id"),
        table_number=payload.get("table_number"),
        customer_name=payload.get("customer_name"),
        customer_phone=payload.get("customer_phone"),
        cashier_name=staff.get("name") or payload.get("cashier_name") or "Cashier",
        items_json=items,
        subtotal=subtotal,
        notes=payload.get("notes"),
    )
    db.add(held)
    db.commit()
    db.refresh(held)
    return held


@router.get("/pos/bills/held")
def list_held_bills(
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(HeldBill).filter(HeldBill.status == "HELD").order_by(HeldBill.created_at.desc()).all()


@router.post("/pos/bills/{held_id}/resume")
def resume_held_bill(
    held_id: str,
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    held = db.query(HeldBill).filter(HeldBill.id == held_id).first()
    if not held:
        raise HTTPException(status_code=404, detail="Held bill not found.")
    if held.status != "HELD":
        raise HTTPException(status_code=400, detail=f"Bill is already {held.status}.")
    held.status = "RESUMED"
    held.resumed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(held)
    return held


@router.post("/pos/payments/record")
def record_pos_payment(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    """Record split or partial payment with strict idempotency protection."""
    order_id = payload.get("order_id")
    idempotency_key = str(payload.get("idempotency_key") or "").strip()
    amount = float(payload.get("amount", 0.0))
    payment_mode = str(payload.get("payment_mode", "UPI")).upper()

    if not order_id or not idempotency_key or amount <= 0:
        raise HTTPException(status_code=400, detail="order_id, idempotency_key, and positive amount are required.")

    existing = db.query(PaymentTransaction).filter(PaymentTransaction.idempotency_key == idempotency_key).first()
    if existing:
        return {"status": "duplicate_prevented", "transaction": existing}

    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    prior_paid = sum(
        t.amount for t in db.query(PaymentTransaction).filter(
            PaymentTransaction.order_id == order_id,
            PaymentTransaction.status == "COMPLETED",
        ).all()
    )
    remaining = round(float(order.final_amount or 0.0) - prior_paid, 2)
    if amount > remaining + 0.01:
        raise HTTPException(status_code=400, detail=f"Overpayment blocked. Remaining balance is ₹{remaining}.")

    txn = PaymentTransaction(
        outlet_id=order.outlet_id,
        order_id=order.id,
        idempotency_key=idempotency_key,
        payment_mode=payment_mode,
        amount=round(amount, 2),
        is_partial=(prior_paid + amount + 0.01 < float(order.final_amount or 0.0)),
        reference_number=payload.get("reference_number"),
        collected_by=staff.get("name") or "Cashier",
    )
    db.add(txn)
    total_now = round(prior_paid + amount, 2)
    if total_now + 0.01 >= float(order.final_amount or 0.0):
        order.payment_status = "PAID"
    db.commit()
    db.refresh(txn)

    AuditService.record(
        db=db,
        action="POS_PAYMENT_RECORDED",
        entity_type="PAYMENT",
        entity_id=txn.id,
        user_name=staff.get("name") or "Cashier",
        user_role=staff.get("role") or "CASHIER",
        order_id=order.id,
        updated_value=f"{payment_mode} ₹{amount:.2f}",
    )
    db.refresh(txn)
    return {"status": "success", "transaction": txn, "total_paid": total_now, "remaining_balance": max(0.0, round(float(order.final_amount or 0.0) - total_now, 2))}


@router.post("/pos/bills/cancel")
def cancel_bill_manager_approved(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    order_id = payload.get("order_id")
    reason = str(payload.get("reason", "")).strip()
    if not order_id or not reason:
        raise HTTPException(status_code=400, detail="order_id and cancellation reason are required.")
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    order.order_status = "CANCELLED"
    order.updated_at = datetime.now(timezone.utc)
    db.commit()
    AuditService.record(
        db=db,
        action="MANAGER_BILL_CANCELLED",
        entity_type="ORDER",
        entity_id=order.id,
        user_name=staff.get("name") or "Manager",
        user_role=staff.get("role") or "MANAGER",
        order_id=order.id,
        updated_value="CANCELLED",
        details={"reason": reason},
    )
    return {"status": "success", "order_id": order.id, "order_status": "CANCELLED"}


@router.post("/pos/bills/refund")
def authorize_refund(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    order_id = payload.get("order_id")
    amount = float(payload.get("refund_amount", 0.0))
    reason = str(payload.get("reason", "")).strip()
    if not order_id or amount <= 0 or not reason:
        raise HTTPException(status_code=400, detail="order_id, positive refund_amount, and reason are required.")
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if amount > float(order.final_amount or 0.0):
        raise HTTPException(status_code=400, detail="Refund amount cannot exceed order total.")
    refund = BillRefund(
        outlet_id=order.outlet_id,
        order_id=order.id,
        refund_amount=round(amount, 2),
        refund_mode=str(payload.get("refund_mode", "UPI")).upper(),
        reason=reason,
        requested_by=payload.get("requested_by") or staff.get("name") or "Cashier",
        approved_by_manager=staff.get("name") or "Manager",
    )
    db.add(refund)
    order.payment_status = "REFUNDED"
    db.commit()
    db.refresh(refund)
    AuditService.record(
        db=db,
        action="MANAGER_REFUND_AUTHORIZED",
        entity_type="REFUND",
        entity_id=refund.id,
        user_name=staff.get("name") or "Manager",
        user_role=staff.get("role") or "MANAGER",
        order_id=order.id,
        updated_value=f"REFUND ₹{amount:.2f}",
        details={"reason": reason},
    )
    db.refresh(refund)
    return refund


@router.post("/pos/tables/merge")
def merge_tables(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    """Merge source table orders into destination table (Staff/Manager only)."""
    source_num = str(payload.get("source_table_number", "")).strip()
    target_num = str(payload.get("target_table_number", "")).strip()
    if not source_num or not target_num or source_num == target_num:
        raise HTTPException(status_code=400, detail="Distinct source_table_number and target_table_number required.")

    src = db.query(RestaurantTable).filter(RestaurantTable.table_number == source_num).first()
    dst = db.query(RestaurantTable).filter(RestaurantTable.table_number == target_num).first()
    if not src or not dst:
        raise HTTPException(status_code=404, detail="Source or target table not found.")

    active_orders = db.query(Order).filter(
        Order.table_number == source_num,
        Order.order_status.notin_(["CANCELLED", "REJECTED", "COMPLETED"]),
    ).all()
    if not active_orders:
        raise HTTPException(status_code=400, detail=f"No active orders on Table {source_num} to merge.")

    target_session = dst.active_session_id or f"DS-{dst.table_number}-{uuid.uuid4().hex[:8].upper()}"
    for o in active_orders:
        o.table_number = dst.table_number
        o.dining_session_id = target_session
    dst.is_occupied = True
    dst.operational_status = "OCCUPIED"
    dst.active_session_id = target_session
    src.is_occupied = False
    src.operational_status = "AVAILABLE"
    src.active_session_id = None
    src.current_order_id = None
    db.commit()
    return {"status": "success", "merged_orders": len(active_orders), "target_table": dst.table_number, "dining_session_id": target_session}


# ---------------------------------------------------------------------------
# MODULE 2: KITCHEN STATIONS & PHYSICAL PRINTER ADAPTERS
# ---------------------------------------------------------------------------

def _ensure_default_stations(db: Session) -> List[KitchenStation]:
    existing = db.query(KitchenStation).all()
    if not existing:
        for code, name, dept, sla in DEFAULT_STATIONS:
            db.add(KitchenStation(code=code, name=name, department=dept, sla_minutes=sla))
        db.commit()
        existing = db.query(KitchenStation).all()
    return existing


@router.get("/kds/stations")
def list_kitchen_stations(
    staff: dict = Depends(require_staff_role(KITCHEN_ROLES)),
    db: Session = Depends(get_db),
):
    return _ensure_default_stations(db)


@router.post("/kds/stations")
def create_kitchen_station(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    code = str(payload.get("code", "")).strip().upper()
    name = str(payload.get("name", "")).strip()
    if not code or not name:
        raise HTTPException(status_code=400, detail="Station code and name are required.")
    st = KitchenStation(
        outlet_id=payload.get("outlet_id"),
        code=code,
        name=name,
        department=str(payload.get("department", "FOOD")).upper(),
        sla_minutes=int(payload.get("sla_minutes", 15)),
    )
    db.add(st)
    db.commit()
    db.refresh(st)
    return st


@router.get("/kds/tickets/by-station/{station_code}")
def get_tickets_by_station(
    station_code: str,
    staff: dict = Depends(require_staff_role(KITCHEN_ROLES)),
    db: Session = Depends(get_db),
):
    _ensure_default_stations(db)
    code = station_code.strip().upper()
    orders = db.query(Order).filter(
        Order.order_status.in_(["PLACED", "ACCEPTED", "PREPARING", "READY"]),
    ).order_by(Order.created_at.asc()).all()

    now = datetime.now(timezone.utc)
    tickets = []
    for o in orders:
        items = db.query(OrderItem).filter(OrderItem.order_id == o.id, OrderItem.item_status != "REJECTED").all()
        matched = [
            it for it in items
            if (it.kitchen_station or "MAIN_KITCHEN").upper() == code
            or (code == "BEVERAGE" and it.department == "BEVERAGE")
            or (code == "MAIN_KITCHEN" and it.department == "FOOD" and not it.kitchen_station)
        ]
        if matched:
            created = o.created_at.replace(tzinfo=timezone.utc) if o.created_at and o.created_at.tzinfo is None else o.created_at
            elapsed = int((now - created).total_seconds() // 60) if created else 0
            tickets.append({
                "order_id": o.id,
                "order_number": o.order_number,
                "table_number": o.table_number,
                "station_code": code,
                "elapsed_minutes": elapsed,
                "is_delayed": elapsed > 18,
                "items": [{"id": it.id, "item_name": it.item_name, "quantity": it.quantity, "status": it.item_status} for it in matched],
            })
    return tickets


@router.get("/kds/printers")
def list_printers(
    staff: dict = Depends(require_staff_role(KITCHEN_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(PrinterDevice).order_by(PrinterDevice.created_at.desc()).all()


@router.post("/kds/printers")
def register_printer(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    printer = PrinterDevice(
        outlet_id=payload.get("outlet_id"),
        name=str(payload.get("name", "Kitchen Printer")).strip(),
        role=str(payload.get("role", "KITCHEN")).upper(),
        station_code=payload.get("station_code"),
        protocol=str(payload.get("protocol", "NETWORK_ESCPOS")).upper(),
        address=payload.get("address"),
        connection_status="NOT_CONNECTED",  # Requires real hardware heartbeat before claiming CONNECTED
    )
    db.add(printer)
    db.commit()
    db.refresh(printer)
    return printer


@router.post("/kds/print-jobs")
def dispatch_print_job(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(KITCHEN_ROLES)),
    db: Session = Depends(get_db),
):
    """Queue physical print job with duplicate-print protection & honest printer connectivity status."""
    idempotency_key = str(payload.get("idempotency_key") or f"PRT-{uuid.uuid4().hex[:10]}").strip()
    existing = db.query(PrintJobLog).filter(PrintJobLog.idempotency_key == idempotency_key).first()
    if existing:
        return {"status": "duplicate_print_prevented", "job": existing}

    printer_id = payload.get("printer_id")
    printer = db.query(PrinterDevice).filter(PrinterDevice.id == printer_id).first() if printer_id else None
    is_reprint = bool(payload.get("is_reprint", False))

    if not printer or printer.connection_status != "CONNECTED":
        job_status = "FAILED_PRINTER_OFFLINE"
        err = "No connected physical printer verified; digital KDS ticket remains active."
    else:
        job_status = "PRINTED"
        err = None

    job = PrintJobLog(
        outlet_id=payload.get("outlet_id"),
        printer_id=printer.id if printer else None,
        order_id=payload.get("order_id"),
        job_type="REPRINT_KOT" if is_reprint else str(payload.get("job_type", "KOT")).upper(),
        idempotency_key=idempotency_key,
        is_reprint=is_reprint,
        requested_by=staff.get("name") or "Staff",
        status=job_status,
        error_message=err,
        payload_preview=payload.get("payload_preview"),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    if is_reprint:
        AuditService.record(
            db=db,
            action="KOT_REPRINTED",
            entity_type="PRINT_JOB",
            entity_id=job.id,
            user_name=staff.get("name") or "Staff",
            user_role=staff.get("role") or "STAFF",
            order_id=payload.get("order_id"),
        )
        db.refresh(job)
    return job


@router.get("/kds/print-jobs")
def list_print_jobs(
    staff: dict = Depends(require_staff_role(KITCHEN_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(PrintJobLog).order_by(PrintJobLog.created_at.desc()).limit(100).all()
