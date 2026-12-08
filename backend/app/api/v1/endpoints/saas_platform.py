"""
PUBLIQ Commercial SaaS Platform:
1. Self-service Restaurant Onboarding (Account -> Business -> Outlet -> Tables -> Kitchen -> Billing -> Go-Live)
2. Tenant-Isolated Configurable Business Settings
3. Platform Super-Admin Tenant Management, Health & Auditable Support Access
"""

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    get_password_hash, create_access_token, create_refresh_token,
    generate_secure_qr_token, require_staff_role,
)
from app.models import (
    Restaurant, Outlet, DiningArea, RestaurantTable, TableQrToken,
    Employee, MenuCategory, MenuItem, Order,
    TaxConfiguration, KitchenStation,
    TenantSettings, SubscriptionRecord, SupportAccessAudit,
)
from app.services.audit_service import AuditService

router = APIRouter()

TENANT_OWNER_ROLES = ["SUPER_ADMIN", "RESTAURANT_OWNER", "OWNER", "GENERAL_MANAGER", "MANAGER"]
PLATFORM_ROLES = ["PLATFORM_ADMIN", "SUPER_ADMIN"]


def _verify_tenant_scope(staff: dict, restaurant_id: str) -> None:
    """Strictly isolate tenant data so Restaurant A can never read/write Restaurant B."""
    caller_rest = staff.get("restaurant_id")
    role = str(staff.get("role") or "").upper()
    if role == "PLATFORM_ADMIN" and not caller_rest:
        # Platform admins must use auditable support-access endpoint for tenant data
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform admins must initiate auditable support access to view tenant data.",
        )
    if caller_rest and caller_rest != restaurant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Cross-tenant data access is strictly prohibited.",
        )


def _slugify(val: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", val.lower()).strip("-")
    return s or f"rest-{uuid.uuid4().hex[:6]}"


@router.post("/onboarding/register")
def onboard_new_restaurant(payload: Dict[str, Any] = Body(...), db: Session = Depends(get_db)):
    """
    Complete self-service restaurant onboarding in one atomic transaction:
    Creates Restaurant, Outlet, TenantSettings, Owner Employee, DiningArea,
    initial Tables + HMAC QR tokens, KitchenStations, TaxConfiguration, and SubscriptionRecord.
    """
    restaurant_name = str(payload.get("restaurant_name", "")).strip()
    owner_name = str(payload.get("owner_name", "")).strip()
    owner_email = str(payload.get("owner_email", "")).strip().lower()
    owner_phone = str(payload.get("owner_phone", "")).strip()
    password = str(payload.get("password", "")).strip()

    if not restaurant_name or not owner_name or not owner_email or len(password) < 6:
        raise HTTPException(
            status_code=400,
            detail="restaurant_name, owner_name, owner_email, and password (min 6 chars) are required.",
        )

    if db.query(Employee).filter(Employee.email == owner_email).first():
        raise HTTPException(status_code=400, detail="An account with this owner_email already exists.")

    rest = Restaurant(
        name=restaurant_name,
        legal_name=payload.get("legal_name") or f"{restaurant_name} Hospitality",
        gstin=payload.get("gstin") or "",
        brand_tagline=payload.get("tagline") or "Fine Dining & Hospitality",
        logo_url=payload.get("logo_url") or "/images/logo.png",
    )
    db.add(rest)
    db.flush()

    outlet_code = f"OUT-{uuid.uuid4().hex[:6].upper()}"
    outlet = Outlet(
        restaurant_id=rest.id,
        name=payload.get("outlet_name") or f"{restaurant_name} - Main Branch",
        code=outlet_code,
        address=payload.get("address") or "",
        city=payload.get("city") or "Bengaluru",
        state=payload.get("state") or "Karnataka",
        postal_code=payload.get("postal_code") or "560001",
        phone=owner_phone,
        email=owner_email,
        is_active=True,
    )
    db.add(outlet)
    db.flush()

    settings_row = TenantSettings(
        restaurant_id=rest.id,
        restaurant_name=restaurant_name,
        owner_name=owner_name,
        logo_url=payload.get("logo_url"),
        address=payload.get("address") or "",
        upi_id=payload.get("upi_id"),
        gstin=payload.get("gstin"),
        cgst_rate=float(payload.get("cgst_rate", 2.5)),
        sgst_rate=float(payload.get("sgst_rate", 2.5)),
        service_charge_rate=float(payload.get("service_charge_rate", 0.0)),
        currency=str(payload.get("currency", "INR")).upper(),
        timezone_name=str(payload.get("timezone_name", "Asia/Kolkata")),
        invoice_prefix=str(payload.get("invoice_prefix", outlet_code[:6])).upper(),
        invoice_footer=str(payload.get("invoice_footer", f"Thank you for dining at {restaurant_name}!")),
    )
    db.add(settings_row)

    db.add(TaxConfiguration(
        outlet_id=outlet.id,
        name=f"{restaurant_name} Default Tax",
        tax_type="GST",
        cgst_rate=settings_row.cgst_rate,
        sgst_rate=settings_row.sgst_rate,
        service_charge_rate=settings_row.service_charge_rate,
        gstin=settings_row.gstin,
    ))

    sub = SubscriptionRecord(
        restaurant_id=rest.id,
        plan_name=str(payload.get("plan_name", "PRO_HOSPITALITY")).upper(),
        status="ACTIVE",
        max_outlets=5,
    )
    db.add(sub)

    import secrets as _sec
    assigned_pin = str(payload.get("pin_code") or (_sec.randbelow(9000) + 1000))[:4]
    owner_emp = Employee(
        outlet_id=outlet.id,
        name=owner_name,
        email=owner_email,
        phone=owner_phone,
        role="RESTAURANT_OWNER",
        pin_code=assigned_pin,
        hashed_password=get_password_hash(password),
        is_active=True,
    )
    db.add(owner_emp)
    db.flush()

    area = DiningArea(outlet_id=outlet.id, name=payload.get("dining_area_name") or "Main Dining")
    db.add(area)
    db.flush()

    table_count = max(1, min(50, int(payload.get("initial_tables", 6))))
    created_tables = []
    for idx in range(1, table_count + 1):
        tnum = f"{outlet_code[:3]}-{idx:02d}"
        tbl = RestaurantTable(
            outlet_id=outlet.id,
            area_id=area.id,
            table_number=tnum,
            capacity=4,
            operational_status="AVAILABLE",
            is_occupied=False,
        )
        db.add(tbl)
        db.flush()
        tok = generate_secure_qr_token(outlet.id, tbl.id, tbl.table_number)
        db.add(TableQrToken(table_id=tbl.id, token=tok, qr_url=f"/menu?qr={tok}", is_active=True))
        created_tables.append(tnum)

    # Create tenant-specific kitchen stations if codes don't collide
    for code, sname, dept, sla in [
        (f"{outlet_code}_KITCHEN", "Main Kitchen", "FOOD", 18),
        (f"{outlet_code}_BAR", "Bar Station", "BEVERAGE", 8),
    ]:
        db.add(KitchenStation(outlet_id=outlet.id, code=code, name=sname, department=dept, sla_minutes=sla))

    db.commit()

    claims = {
        "sub": owner_emp.id,
        "role": "RESTAURANT_OWNER",
        "name": owner_name,
        "restaurant_id": rest.id,
        "outlet_id": outlet.id,
    }
    return {
        "status": "onboarded",
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "outlet_id": outlet.id,
        "outlet_code": outlet.code,
        "tables_created": created_tables,
        "subscription_plan": sub.plan_name,
        "access_token": create_access_token(claims),
        "refresh_token": create_refresh_token(claims),
    }


@router.get("/settings/{restaurant_id}")
def get_tenant_settings(
    restaurant_id: str,
    staff: dict = Depends(require_staff_role(TENANT_OWNER_ROLES)),
    db: Session = Depends(get_db),
):
    _verify_tenant_scope(staff, restaurant_id)
    cfg = db.query(TenantSettings).filter(TenantSettings.restaurant_id == restaurant_id).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Tenant settings not found.")
    return cfg


@router.put("/settings/{restaurant_id}")
def update_tenant_settings(
    restaurant_id: str,
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(TENANT_OWNER_ROLES)),
    db: Session = Depends(get_db),
):
    _verify_tenant_scope(staff, restaurant_id)
    cfg = db.query(TenantSettings).filter(TenantSettings.restaurant_id == restaurant_id).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Tenant settings not found.")
    for field in [
        "restaurant_name", "owner_name", "logo_url", "address", "upi_id",
        "gstin", "currency", "timezone_name", "invoice_prefix", "invoice_footer",
    ]:
        if field in payload and payload[field] is not None:
            setattr(cfg, field, str(payload[field]))
    for num_field in ["cgst_rate", "sgst_rate", "service_charge_rate"]:
        if num_field in payload and payload[num_field] is not None:
            setattr(cfg, num_field, float(payload[num_field]))
    cfg.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cfg)
    return cfg


@router.get("/tenants/{restaurant_id}/summary")
def get_tenant_operational_summary(
    restaurant_id: str,
    staff: dict = Depends(require_staff_role(TENANT_OWNER_ROLES)),
    db: Session = Depends(get_db),
):
    _verify_tenant_scope(staff, restaurant_id)
    outlets = db.query(Outlet).filter(Outlet.restaurant_id == restaurant_id).all()
    outlet_ids = [o.id for o in outlets]
    tables_count = db.query(RestaurantTable).filter(RestaurantTable.outlet_id.in_(outlet_ids)).count() if outlet_ids else 0
    orders = db.query(Order).filter(Order.outlet_id.in_(outlet_ids), Order.order_status != "CANCELLED").all() if outlet_ids else []
    return {
        "restaurant_id": restaurant_id,
        "outlets_count": len(outlets),
        "tables_count": tables_count,
        "orders_count": len(orders),
        "total_revenue": round(sum(float(o.final_amount or 0.0) for o in orders), 2),
    }


@router.get("/platform/tenants")
def list_platform_tenants(
    staff: dict = Depends(require_staff_role(PLATFORM_ROLES)),
    db: Session = Depends(get_db),
):
    """Platform Super-Admin view: metadata, subscription status & outlet counts (no raw customer PII)."""
    restaurants = db.query(Restaurant).order_by(Restaurant.created_at.desc()).all()
    out = []
    for r in restaurants:
        sub = db.query(SubscriptionRecord).filter(SubscriptionRecord.restaurant_id == r.id).first()
        cfg = db.query(TenantSettings).filter(TenantSettings.restaurant_id == r.id).first()
        outlet_cnt = db.query(Outlet).filter(Outlet.restaurant_id == r.id).count()
        out.append({
            "restaurant_id": r.id,
            "name": r.name,
            "legal_name": r.legal_name,
            "owner_name": cfg.owner_name if cfg else None,
            "currency": cfg.currency if cfg else "INR",
            "outlets_count": outlet_cnt,
            "plan_name": sub.plan_name if sub else "LEGACY",
            "status": sub.status if sub else "ACTIVE",
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return {"total_tenants": len(out), "tenants": out}


@router.post("/platform/tenants/{restaurant_id}/status")
def update_tenant_subscription_status(
    restaurant_id: str,
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(PLATFORM_ROLES)),
    db: Session = Depends(get_db),
):
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not rest:
        raise HTTPException(status_code=404, detail="Restaurant tenant not found.")
    sub = db.query(SubscriptionRecord).filter(SubscriptionRecord.restaurant_id == restaurant_id).first()
    if not sub:
        sub = SubscriptionRecord(restaurant_id=restaurant_id)
        db.add(sub)
    if "status" in payload:
        new_st = str(payload["status"]).upper()
        if new_st not in ["TRIAL", "ACTIVE", "SUSPENDED"]:
            raise HTTPException(status_code=400, detail="Status must be TRIAL, ACTIVE, or SUSPENDED.")
        sub.status = new_st
    if "plan_name" in payload:
        sub.plan_name = str(payload["plan_name"]).upper()
    sub.updated_at = datetime.now(timezone.utc)
    db.commit()
    AuditService.record(
        db=db,
        action="PLATFORM_TENANT_STATUS_UPDATED",
        entity_type="TENANT",
        entity_id=restaurant_id,
        user_name=staff.get("name") or "Platform Admin",
        user_role=staff.get("role") or "PLATFORM_ADMIN",
        updated_value=f"{sub.plan_name}:{sub.status}",
    )
    db.refresh(sub)
    return sub


@router.post("/platform/support-access")
def log_auditable_support_access(
    payload: Dict[str, Any] = Body(...),
    staff: dict = Depends(require_staff_role(PLATFORM_ROLES)),
    db: Session = Depends(get_db),
):
    target_id = payload.get("restaurant_id")
    reason = str(payload.get("reason", "")).strip()
    if not target_id or not reason:
        raise HTTPException(status_code=400, detail="restaurant_id and support reason are required.")
    entry = SupportAccessAudit(
        platform_admin_id=str(staff.get("sub") or "platform-admin"),
        platform_admin_name=str(staff.get("name") or "Platform Admin"),
        target_restaurant_id=target_id,
        reason=reason,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@router.get("/platform/health")
def get_platform_system_health(
    staff: dict = Depends(require_staff_role(PLATFORM_ROLES)),
    db: Session = Depends(get_db),
):
    return {
        "status": "healthy",
        "restaurants_count": db.query(Restaurant).count(),
        "outlets_count": db.query(Outlet).count(),
        "orders_count": db.query(Order).count(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
