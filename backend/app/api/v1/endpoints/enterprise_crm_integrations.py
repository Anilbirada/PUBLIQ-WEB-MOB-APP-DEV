"""
PUBLIQ 3.0 — Modules 7, 8, 9 & 10:
Customer CRM & Loyalty Engine, Zomato/Swiggy Aggregator Connectors,
WhatsApp Business Messaging & Consent Ledger, and Tally Accounting Exports.
"""

import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_staff_role, require_outlet_access
from app.models import (
    Customer, Order, OrderItem, CustomerReview, MenuItem,
    LoyaltyRule, LoyaltyLedger,
    AggregatorConnector, AggregatorOrder, IntegrationLog,
    WhatsAppTemplate, WhatsAppConsent, WhatsAppMessageLog,
    PosBill, PurchaseOrder, Expense, Supplier, TallyExportBatch,
)

router = APIRouter()

STAFF_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER", "CASHIER", "WAITER", "CAPTAIN", "ACCOUNTANT",
]
MANAGER_ROLES = [
    "SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER",
    "RESTAURANT_MANAGER", "MANAGER", "ACCOUNTANT",
]


def _compute_tier(total_spent: float) -> str:
    if total_spent >= 50000:
        return "VIP"
    if total_spent >= 20000:
        return "PLATINUM"
    if total_spent >= 7500:
        return "GOLD"
    return "SILVER"


# ---------------------------------------------------------------------------
# MODULE 7: CUSTOMER CRM & LOYALTY ENGINE
# ---------------------------------------------------------------------------

@router.get("/crm/customers/{customer_id}")
def get_crm_customer_profile(
    customer_id: str,
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    cust = db.query(Customer).filter(Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found.")
    orders = db.query(Order).filter(
        (Order.customer_id == cust.id) | (Order.customer_phone == cust.phone)
    ).order_by(Order.created_at.desc()).all()
    total_spent = round(sum(float(o.final_amount or 0.0) for o in orders if o.order_status != "CANCELLED"), 2)
    aov = round(total_spent / len(orders), 2) if orders else 0.0
    ledger = db.query(LoyaltyLedger).filter(LoyaltyLedger.customer_id == cust.id).order_by(LoyaltyLedger.created_at.desc()).limit(50).all()
    reviews = db.query(CustomerReview).filter(CustomerReview.customer_phone == cust.phone).all()
    return {
        "customer_id": cust.id,
        "full_name": cust.full_name,
        "phone": cust.phone,
        "email": cust.email,
        "loyalty_points": cust.loyalty_points,
        "membership_tier": _compute_tier(total_spent),
        "total_orders": len(orders),
        "total_spending": total_spent,
        "average_order_value": aov,
        "last_visit": orders[0].created_at.isoformat() if orders and orders[0].created_at else None,
        "loyalty_ledger": ledger,
        "feedback_count": len(reviews),
    }


@router.get("/crm/loyalty/rules")
def get_loyalty_rules(
    outlet_id: Optional[str] = None,
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    rule = db.query(LoyaltyRule).filter(LoyaltyRule.is_active == True).first()
    if not rule:
        rule = LoyaltyRule(outlet_id=outlet_id, spend_unit_rupees=100.0, points_per_unit=5, min_redeem_points=50, max_redeem_points=2000)
        db.add(rule)
        db.commit()
        db.refresh(rule)
    return rule


@router.post("/crm/loyalty/rules")
def update_loyalty_rules(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    rule = db.query(LoyaltyRule).filter(LoyaltyRule.is_active == True).first()
    if not rule:
        rule = LoyaltyRule()
        db.add(rule)
    rule.spend_unit_rupees = float(payload.get("spend_unit_rupees", rule.spend_unit_rupees or 100.0))
    rule.points_per_unit = int(payload.get("points_per_unit", rule.points_per_unit or 5))
    rule.min_redeem_points = int(payload.get("min_redeem_points", rule.min_redeem_points or 50))
    rule.max_redeem_points = int(payload.get("max_redeem_points", rule.max_redeem_points or 2000))
    rule.expiry_days = int(payload.get("expiry_days", rule.expiry_days or 365))
    rule.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(rule)
    return rule


@router.post("/crm/loyalty/earn")
def earn_loyalty_points(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    """Idempotent points earning: never awards points twice for the same order."""
    customer_id = payload.get("customer_id")
    order_id = payload.get("order_id")
    amount = float(payload.get("order_amount", 0.0))
    if not customer_id or not order_id or amount <= 0:
        raise HTTPException(status_code=400, detail="customer_id, order_id, and positive order_amount required.")

    idemp_key = f"EARN:{order_id}"
    existing = db.query(LoyaltyLedger).filter(LoyaltyLedger.idempotency_key == idemp_key).first()
    if existing:
        return {"status": "duplicate_prevented", "entry": existing}

    cust = db.query(Customer).filter(Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found.")

    rule = db.query(LoyaltyRule).filter(LoyaltyRule.is_active == True).first()
    unit = float(rule.spend_unit_rupees if rule else 100.0)
    per_unit = int(rule.points_per_unit if rule else 5)
    pts = int((amount // unit) * per_unit)
    if pts <= 0:
        return {"status": "zero_points_earned", "points": 0}

    cust.loyalty_points = int(cust.loyalty_points or 0) + pts
    entry = LoyaltyLedger(
        customer_id=cust.id,
        order_id=order_id,
        idempotency_key=idemp_key,
        transaction_type="EARN",
        points=pts,
        description=f"Earned {pts} pts on ₹{amount:.2f}",
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"status": "success", "points_earned": pts, "new_balance": cust.loyalty_points, "entry": entry}


@router.post("/crm/loyalty/redeem")
def redeem_loyalty_points(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    customer_id = payload.get("customer_id")
    points = int(payload.get("points", 0))
    order_id = payload.get("order_id")
    idemp_key = str(payload.get("idempotency_key") or f"REDEEM:{customer_id}:{order_id or uuid.uuid4().hex[:8]}")

    existing = db.query(LoyaltyLedger).filter(LoyaltyLedger.idempotency_key == idemp_key).first()
    if existing:
        return {"status": "duplicate_prevented", "entry": existing}

    cust = db.query(Customer).filter(Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found.")

    rule = db.query(LoyaltyRule).filter(LoyaltyRule.is_active == True).first()
    min_pts = int(rule.min_redeem_points if rule else 50)
    max_pts = int(rule.max_redeem_points if rule else 2000)
    if points < min_pts or points > max_pts:
        raise HTTPException(status_code=400, detail=f"Redemption must be between {min_pts} and {max_pts} points.")
    if int(cust.loyalty_points or 0) < points:
        raise HTTPException(status_code=400, detail="Insufficient loyalty points.")

    cust.loyalty_points = int(cust.loyalty_points or 0) - points
    discount_value = round(points * float(rule.rupees_per_point_redeem if rule else 1.0), 2)
    entry = LoyaltyLedger(
        customer_id=cust.id,
        order_id=order_id,
        idempotency_key=idemp_key,
        transaction_type="REDEEM",
        points=-points,
        description=f"Redeemed {points} pts for ₹{discount_value:.2f}",
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"status": "success", "discount_value": discount_value, "new_balance": cust.loyalty_points}


@router.post("/crm/loyalty/reverse")
def reverse_loyalty_points(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    order_id = payload.get("order_id")
    if not order_id:
        raise HTTPException(status_code=400, detail="order_id is required.")
    rev_key = f"REVERSAL:{order_id}"
    if db.query(LoyaltyLedger).filter(LoyaltyLedger.idempotency_key == rev_key).first():
        return {"status": "already_reversed"}
    earned = db.query(LoyaltyLedger).filter(LoyaltyLedger.idempotency_key == f"EARN:{order_id}").first()
    if not earned:
        return {"status": "no_earned_points_found"}
    cust = db.query(Customer).filter(Customer.id == earned.customer_id).first()
    if cust:
        cust.loyalty_points = max(0, int(cust.loyalty_points or 0) - int(earned.points))
    entry = LoyaltyLedger(
        customer_id=earned.customer_id,
        order_id=order_id,
        idempotency_key=rev_key,
        transaction_type="REVERSAL",
        points=-int(earned.points),
        description=f"Reversed {earned.points} pts due to refund/cancellation",
    )
    db.add(entry)
    db.commit()
    return {"status": "reversed", "points_reversed": earned.points}


@router.get("/crm/feedback/analytics")
def get_feedback_analytics(
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    reviews = db.query(CustomerReview).all()
    if not reviews:
        return {"total_reviews": 0, "avg_overall": 0.0, "avg_food": 0.0, "avg_beverage": 0.0, "avg_service": 0.0}
    n = len(reviews)
    return {
        "total_reviews": n,
        "avg_overall": round(sum(r.rating or 0 for r in reviews) / n, 2),
        "avg_food": round(sum(r.food_rating or r.rating or 0 for r in reviews) / n, 2),
        "avg_beverage": round(sum(r.drinks_rating or r.rating or 0 for r in reviews) / n, 2),
        "avg_service": round(sum(r.service_rating or r.rating or 0 for r in reviews) / n, 2),
    }


# ---------------------------------------------------------------------------
# MODULE 8: ZOMATO & SWIGGY AGGREGATOR ADAPTERS (SANDBOX / PARTNER-READY)
# ---------------------------------------------------------------------------

def _ensure_connectors(db: Session) -> List[AggregatorConnector]:
    existing = db.query(AggregatorConnector).all()
    if not existing:
        for plat in ["ZOMATO", "SWIGGY"]:
            db.add(AggregatorConnector(platform=plat, mode="SANDBOX", is_configured=False, status="SANDBOX_READY"))
        db.commit()
        existing = db.query(AggregatorConnector).all()
    return existing


@router.get("/aggregators/connectors")
def list_aggregator_connectors(
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    connectors = _ensure_connectors(db)
    logs = db.query(IntegrationLog).filter(IntegrationLog.integration_name.in_(["ZOMATO", "SWIGGY"])).order_by(IntegrationLog.created_at.desc()).limit(20).all()
    return {"connectors": connectors, "recent_logs": logs}


@router.post("/aggregators/{platform}/webhook")
def receive_aggregator_webhook(
    platform: str,
    payload: Dict[str, Any] = Body(...),
    x_aggregator_signature: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """
    Authorized aggregator webhook receiver (Zomato/Swiggy).
    Verifies HMAC signature when secret is configured, rejects duplicates,
    creates a central Order + AggregatorOrder, and logs the event.
    """
    plat = platform.strip().upper()
    if plat not in ["ZOMATO", "SWIGGY"]:
        raise HTTPException(status_code=400, detail="Unsupported aggregator platform.")

    secret = os.getenv(f"{plat}_WEBHOOK_SECRET", "")
    if secret:
        body_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
        expected = hmac.new(secret.encode("utf-8"), body_bytes, hashlib.sha256).hexdigest()
        if not x_aggregator_signature or not hmac.compare_digest(x_aggregator_signature, expected):
            db.add(IntegrationLog(integration_name=plat, direction="INBOUND", status="REJECTED", message="Invalid HMAC webhook signature"))
            db.commit()
            raise HTTPException(status_code=401, detail="Invalid aggregator webhook signature.")
    elif not payload.get("sandbox_mode"):
        raise HTTPException(status_code=401, detail=f"{plat} live webhook secret is not configured; pass sandbox_mode=true for sandbox testing.")

    ext_id = str(payload.get("external_order_id") or "").strip()
    if not ext_id:
        raise HTTPException(status_code=400, detail="external_order_id is required.")

    dup = db.query(AggregatorOrder).filter(AggregatorOrder.platform == plat, AggregatorOrder.external_order_id == ext_id).first()
    if dup:
        return {"status": "duplicate_order_ignored", "aggregator_order_id": dup.id, "local_order_id": dup.local_order_id}

    items = payload.get("items") or []
    subtotal = round(sum(float(i.get("unit_price", 0)) * int(i.get("quantity", 1)) for i in items), 2)
    cgst = round(subtotal * 0.025, 2)
    sgst = round(subtotal * 0.025, 2)
    final_amt = round(subtotal + cgst + sgst, 2)

    local_order = Order(
        outlet_id=payload.get("outlet_id") or "default-outlet",
        order_number=f"{plat[:3]}-{ext_id[-6:].upper()}",
        dining_channel="DELIVERY",
        customer_name=payload.get("customer_name") or f"{plat} Guest",
        customer_phone=payload.get("customer_phone"),
        order_status="PLACED",
        payment_status="PAID",
        payment_method="UPI",
        subtotal=subtotal,
        cgst=cgst,
        sgst=sgst,
        final_amount=final_amt,
        idempotency_key=f"AGG:{plat}:{ext_id}",
        sync_source=f"{plat}_AGGREGATOR",
    )
    db.add(local_order)
    db.flush()

    fallback_item = db.query(MenuItem).first()
    for it in items:
        qty = int(it.get("quantity", 1))
        up = float(it.get("unit_price", 0.0))
        resolved_item_id = it.get("item_id") or it.get("menu_item_id") or (fallback_item.id if fallback_item else None)
        if resolved_item_id:
            db.add(OrderItem(
                order_id=local_order.id,
                item_id=resolved_item_id,
                item_name=it.get("item_name", "Aggregator Item"),
                quantity=qty,
                unit_price=up,
                total_price=round(qty * up, 2),
                department="FOOD",
                kitchen_station=it.get("kitchen_station", "MAIN_KITCHEN"),
            ))

    agg = AggregatorOrder(
        outlet_id=local_order.outlet_id,
        platform=plat,
        external_order_id=ext_id,
        local_order_id=local_order.id,
        customer_name=local_order.customer_name,
        total_amount=final_amt,
        status="RECEIVED",
        raw_payload=payload,
    )
    db.add(agg)
    db.add(IntegrationLog(integration_name=plat, direction="INBOUND", status="SUCCESS", message=f"Accepted order {ext_id}", payload_json={"local_order_id": local_order.id}))
    db.commit()
    db.refresh(agg)
    return {"status": "accepted", "aggregator_order_id": agg.id, "local_order_id": local_order.id, "mode": "SANDBOX" if not secret else "LIVE"}


@router.post("/aggregators/{platform}/menu-sync")
def sync_aggregator_menu(
    platform: str,
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    plat = platform.strip().upper()
    items = db.query(MenuItem).all()
    db.add(IntegrationLog(
        integration_name=plat,
        direction="OUTBOUND",
        status="SUCCESS",
        message=f"Sandbox menu sync prepared for {len(items)} items (awaiting partner API credentials for live push).",
    ))
    db.commit()
    return {"platform": plat, "mode": "SANDBOX", "items_prepared": len(items)}


# ---------------------------------------------------------------------------
# MODULE 9: WHATSAPP BUSINESS INTEGRATION (TEMPLATES & CONSENT LEDGER)
# ---------------------------------------------------------------------------

@router.get("/whatsapp/templates")
def list_whatsapp_templates(
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(WhatsAppTemplate).all()


@router.post("/whatsapp/templates")
def create_whatsapp_template(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    tpl = WhatsAppTemplate(
        name=str(payload["name"]).strip(),
        category=str(payload.get("category", "ORDER_STATUS")).upper(),
        body_text=str(payload["body_text"]),
    )
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.post("/whatsapp/consent")
def update_whatsapp_consent(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    phone = str(payload.get("phone", "")).strip()
    if not phone:
        raise HTTPException(status_code=400, detail="phone is required.")
    consent = db.query(WhatsAppConsent).filter(WhatsAppConsent.phone == phone).first()
    if not consent:
        consent = WhatsAppConsent(phone=phone)
        db.add(consent)
    if "transactional_opt_in" in payload:
        consent.transactional_opt_in = bool(payload["transactional_opt_in"])
    if "promotional_opt_in" in payload:
        consent.promotional_opt_in = bool(payload["promotional_opt_in"])
    consent.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(consent)
    return consent


@router.post("/whatsapp/send")
def send_whatsapp_message(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    phone = str(payload.get("phone", "")).strip()
    category = str(payload.get("category", "ORDER_STATUS")).upper()
    tpl_name = str(payload.get("template_name", "custom")).strip()
    body = str(payload.get("body", "")).strip()
    if not phone or not body:
        raise HTTPException(status_code=400, detail="phone and body are required.")

    consent = db.query(WhatsAppConsent).filter(WhatsAppConsent.phone == phone).first()
    if category == "PROMO" and (not consent or not consent.promotional_opt_in):
        log = WhatsAppMessageLog(
            phone=phone, template_name=tpl_name, category=category,
            rendered_body=body, provider_mode="SANDBOX", status="BLOCKED_OPT_OUT",
        )
        db.add(log)
        db.commit()
        raise HTTPException(status_code=403, detail="Promotional message blocked: customer has not opted in.")

    token = os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip()
    phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    if token and phone_number_id:
        import urllib.request
        import urllib.error
        api_url = f"https://graph.facebook.com/v19.0/{phone_number_id}/messages"
        req_body = json.dumps({
            "messaging_product": "whatsapp",
            "to": phone.replace("+", "").replace(" ", ""),
            "type": "text",
            "text": {"body": body},
        }).encode("utf-8")
        req = urllib.request.Request(
            api_url,
            data=req_body,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                status_str = "SENT" if 200 <= resp.status < 300 else "FAILED"
        except Exception:
            status_str = "FAILED"
        provider_mode = "LIVE"
    else:
        provider_mode = "SANDBOX"
        status_str = "QUEUED_SANDBOX"

    log = WhatsAppMessageLog(
        phone=phone,
        template_name=tpl_name,
        category=category,
        rendered_body=body,
        provider_mode=provider_mode,
        status=status_str,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


# ---------------------------------------------------------------------------
# MODULE 10: TALLY & ACCOUNTING EXPORT
# ---------------------------------------------------------------------------

@router.post("/tally/export")
def export_tally_vouchers(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    voucher_type = str(payload.get("voucher_type", "SALES")).upper()
    period_start = str(payload.get("period_start", datetime.now().strftime("%Y-%m-01")))
    period_end = str(payload.get("period_end", datetime.now().strftime("%Y-%m-%d")))
    outlet_id = payload.get("outlet_id")

    export_hash = hashlib.sha256(f"{outlet_id}:{voucher_type}:{period_start}:{period_end}".encode()).hexdigest()
    existing = db.query(TallyExportBatch).filter(TallyExportBatch.export_hash == export_hash).first()
    if existing:
        return {"status": "duplicate_export_prevented", "batch": existing}

    vouchers = []
    if voucher_type == "SALES":
        bills = db.query(PosBill).filter(PosBill.status == "PAID").all()
        for b in bills:
            vouchers.append({"voucher_no": b.bill_number, "subtotal": b.subtotal, "cgst": b.cgst, "sgst": b.sgst, "total": b.final_amount})
    elif voucher_type == "PURCHASE":
        pos = db.query(PurchaseOrder).filter(PurchaseOrder.status.in_(["RECEIVED", "PARTIALLY_RECEIVED"])).all()
        for p in pos:
            vouchers.append({"voucher_no": p.po_number, "supplier_id": p.supplier_id, "total": p.total_amount})
    elif voucher_type == "EXPENSE":
        exps = db.query(Expense).all()
        for e in exps:
            vouchers.append({"title": e.title, "category": e.category, "total": e.amount})
    else:
        sups = db.query(Supplier).all()
        for s in sups:
            vouchers.append({"supplier": s.name, "gstin": s.gstin})

    total_amt = round(sum(float(v.get("total", 0.0)) for v in vouchers), 2)
    batch = TallyExportBatch(
        outlet_id=outlet_id,
        voucher_type=voucher_type,
        period_start=period_start,
        period_end=period_end,
        export_hash=export_hash,
        record_count=len(vouchers),
        total_amount=total_amt,
        status="EXPORTED_OFFLINE",  # Not claiming live Tally connection until configured & tested
        created_by=staff.get("name") or "Accountant",
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return {"status": "exported_offline", "batch": batch, "vouchers": vouchers}


@router.get("/tally/exports")
def list_tally_exports(
    staff: dict = Depends(require_staff_role(MANAGER_ROLES)),
    db: Session = Depends(get_db),
):
    return db.query(TallyExportBatch).order_by(TallyExportBatch.created_at.desc()).limit(50).all()
