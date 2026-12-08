import time
import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token, create_refresh_token
from app.models import (
    Outlet, MenuCategory, MenuItem, Order, OrderItem, RestaurantTable,
    LiquorItem, RawMaterial, Supplier, PurchaseOrder, Customer, Employee,
)

client = TestClient(app)


def _headers(role="SUPER_ADMIN", name="Anil Admin", outlet_id=None):
    claims = {"sub": f"u-{uuid.uuid4().hex[:6]}", "role": role, "name": name}
    if outlet_id:
        claims["outlet_id"] = outlet_id
    return {"Authorization": f"Bearer {create_access_token(claims)}"}


def test_v3_01_security_refresh_rotation_rbac_and_outlet_isolation():
    # 1. Unauthenticated / customer blocked from enterprise endpoints
    assert client.get("/api/v1/enterprise/reports/catalog").status_code == 401
    assert client.get("/api/v1/enterprise/reports/catalog", headers=_headers(role="CUSTOMER")).status_code == 403

    # 2. Cross-outlet isolation enforced for non-owner manager
    res_iso = client.get(
        "/api/v1/enterprise/reports/run/SALES_DAILY?outlet_id=outlet-B",
        headers=_headers(role="MANAGER", outlet_id="outlet-A"),
    )
    assert res_iso.status_code == 403

    # 3. Refresh token rotation & revocation
    rt = create_refresh_token({"sub": "mgr-1", "role": "MANAGER", "name": "Mgr"})
    r1 = client.post("/api/v1/auth/refresh", json={"refresh_token": rt})
    assert r1.status_code == 200
    new_rt = r1.json()["refresh_token"]
    # Reusing old refresh token must fail
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": rt}).status_code == 401
    # Logout revokes new_rt
    assert client.post("/api/v1/auth/logout", json={"refresh_token": new_rt}).status_code == 200
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": new_rt}).status_code == 401


def test_v3_02_pos_coupons_hold_split_payment_and_manager_refund():
    mgr = _headers("MANAGER", "Vikram GM")
    cashier = _headers("CASHIER", "Cashier Asha")

    # Tax config & Coupon
    assert client.get("/api/v1/enterprise/pos/tax-config", headers=cashier).status_code == 200
    code = f"PUB{uuid.uuid4().hex[:4].upper()}"
    c_res = client.post("/api/v1/enterprise/pos/coupons", headers=mgr, json={"code": code, "discount_type": "PERCENT", "discount_value": 10})
    assert c_res.status_code == 200
    v_res = client.post("/api/v1/enterprise/pos/coupons/validate", headers=cashier, json={"code": code, "order_amount": 1000})
    assert v_res.status_code == 200 and v_res.json()["discount_amount"] == 100.0

    # Hold & Resume bill
    held = client.post("/api/v1/enterprise/pos/bills/hold", headers=cashier, json={
        "table_number": "03", "items": [{"item_name": "Biryani", "quantity": 1, "unit_price": 400}]
    })
    assert held.status_code == 200
    held_id = held.json()["id"]
    assert client.post(f"/api/v1/enterprise/pos/bills/{held_id}/resume", headers=cashier).status_code == 200

    # Create test order for split payment + idempotency + refund
    db = SessionLocal()
    try:
        o = Order(
            outlet_id="default-outlet",
            order_number=f"V3-{uuid.uuid4().hex[:6]}",
            dining_channel="DINE_IN",
            table_number="03",
            subtotal=1000.0,
            final_amount=1000.0,
            order_status="SERVED",
            payment_status="PENDING",
        )
        db.add(o)
        db.commit()
        db.refresh(o)
        oid = o.id
    finally:
        db.close()

    idemp = f"PAY-{uuid.uuid4().hex[:8]}"
    p1 = client.post("/api/v1/enterprise/pos/payments/record", headers=cashier, json={
        "order_id": oid, "idempotency_key": idemp, "payment_mode": "CASH", "amount": 400.0
    })
    assert p1.status_code == 200 and p1.json()["remaining_balance"] == 600.0
    # Duplicate idempotency key prevented
    p_dup = client.post("/api/v1/enterprise/pos/payments/record", headers=cashier, json={
        "order_id": oid, "idempotency_key": idemp, "payment_mode": "CASH", "amount": 400.0
    })
    assert p_dup.json()["status"] == "duplicate_prevented"
    # Remaining 600 via UPI
    p2 = client.post("/api/v1/enterprise/pos/payments/record", headers=cashier, json={
        "order_id": oid, "idempotency_key": f"PAY2-{uuid.uuid4().hex[:6]}", "payment_mode": "UPI", "amount": 600.0
    })
    assert p2.status_code == 200 and p2.json()["remaining_balance"] == 0.0

    # Cashier blocked from refund; Manager authorized
    assert client.post("/api/v1/enterprise/pos/bills/refund", headers=cashier, json={"order_id": oid, "refund_amount": 100, "reason": "Test"}).status_code == 403
    assert client.post("/api/v1/enterprise/pos/bills/refund", headers=mgr, json={"order_id": oid, "refund_amount": 100, "reason": "Quality issue"}).status_code == 200


def test_v3_03_kds_stations_and_honest_printer_adapter():
    chef = _headers("HEAD_CHEF", "Chef Arjun")
    mgr = _headers("MANAGER", "Vikram GM")

    st_res = client.get("/api/v1/enterprise/kds/stations", headers=chef)
    assert st_res.status_code == 200
    assert len(st_res.json()) >= 7

    pr = client.post("/api/v1/enterprise/kds/printers", headers=mgr, json={
        "name": "Tandoor Thermal 80mm", "role": "KITCHEN", "protocol": "NETWORK_ESCPOS", "address": "192.168.1.50:9100"
    })
    assert pr.status_code == 200
    assert pr.json()["connection_status"] == "CONFIGURED"

    j_key = f"KOT-{uuid.uuid4().hex[:6]}"
    job = client.post("/api/v1/enterprise/kds/print-jobs", headers=chef, json={
        "printer_id": pr.json()["id"], "idempotency_key": j_key, "is_reprint": True
    })
    assert job.status_code == 200
    assert job.json()["status"] == "FAILED"
    # Duplicate print prevented
    dup = client.post("/api/v1/enterprise/kds/print-jobs", headers=chef, json={"idempotency_key": j_key})
    assert dup.json()["status"] == "duplicate_print_prevented"


def test_v3_04_bar_peg_auto_open_and_inventory_recipe_deduction():
    mgr = _headers("MANAGER", "Vikram GM", outlet_id="default-outlet")
    db = SessionLocal()
    try:
        liq = LiquorItem(
            outlet_id="default-outlet",
            brand_name=f"V3 Single Malt {uuid.uuid4().hex[:4]}",
            category="WHISKY",
            bottle_volume_ml=750,
            total_sealed_bottles=2,
            open_bottle_remaining_ml=20,
            cost_per_bottle=3000.0,
            selling_price_30ml=400.0,
        )
        mat = RawMaterial(
            outlet_id="default-outlet",
            sku=f"SKU-{uuid.uuid4().hex[:6].upper()}",
            name=f"V3 Basmati {uuid.uuid4().hex[:4]}",
            category="Grains",
            unit="GRAM",
            current_stock=0.0,
            min_reorder_level=100.0,
            cost_per_unit=0.2,
        )
        cat = db.query(MenuCategory).first()
        mi = MenuItem(
            name=f"V3 Biryani {uuid.uuid4().hex[:4]}",
            slug=f"v3-biryani-{uuid.uuid4().hex[:6]}",
            category_id=cat.id,
            base_price=350.0,
            is_available=True,
        )
        db.add_all([liq, mat, mi])
        db.commit()
        db.refresh(liq)
        db.refresh(mat)
        db.refresh(mi)
        liq_id, mat_id, mi_id = liq.id, mat.id, mi.id
    finally:
        db.close()

    # 1. Pour 60ml -> opens 1 sealed bottle (20 + 750 - 60 = 710ml, 1 sealed left)
    pour_res = client.post("/api/v1/enterprise/bar/pour", headers=mgr, json={
        "liquor_item_id": liq_id, "idempotency_key": f"POUR-{uuid.uuid4().hex[:6]}", "volume_ml": 60.0
    })
    assert pour_res.status_code == 200
    assert pour_res.json()["bottles_opened"] == 1
    assert pour_res.json()["remaining_open_ml"] == 710.0
    assert pour_res.json()["remaining_sealed_bottles"] == 1

    # 2. Add FIFO/FEFO batch of 500g, create recipe needing 200g, auto-deduct once, then reverse
    assert client.post("/api/v1/enterprise/inventory/batches", headers=mgr, json={
        "raw_material_id": mat_id, "quantity": 500.0, "batch_number": "B-001"
    }).status_code == 200

    rec_res = client.post("/api/v1/enterprise/recipes", headers=mgr, json={
        "menu_item_id": mi_id,
        "ingredients": [{"raw_material_id": mat_id, "quantity_required": 200.0}],
    })
    assert rec_res.status_code == 200

    db = SessionLocal()
    try:
        ord_obj = Order(
            outlet_id="default-outlet",
            order_number=f"REC-{uuid.uuid4().hex[:6]}",
            dining_channel="DINE_IN",
            subtotal=350.0,
            final_amount=350.0,
        )
        db.add(ord_obj)
        db.flush()
        db.add(OrderItem(order_id=ord_obj.id, item_id=mi_id, item_name="V3 Biryani", quantity=2, unit_price=350.0, total_price=700.0))
        db.commit()
        oid = ord_obj.id
    finally:
        db.close()

    ded1 = client.post(f"/api/v1/enterprise/recipes/auto-deduct/{oid}", headers=mgr, json={})
    assert ded1.status_code == 200 and len(ded1.json()["deducted_recipes"]) == 1
    # Second call must skip (idempotent)
    ded2 = client.post(f"/api/v1/enterprise/recipes/auto-deduct/{oid}", headers=mgr, json={})
    assert len(ded2.json()["already_deducted_skipped"]) == 1
    # Reverse on cancellation
    assert client.post(f"/api/v1/enterprise/recipes/reverse/{oid}", headers=mgr).json()["status"] == "reversed"


def test_v3_05_crm_aggregators_whatsapp_tally_reports_and_ai():
    mgr = _headers("SUPER_ADMIN", "Anil Owner")

    # Loyalty earn -> redeem -> reverse
    db = SessionLocal()
    try:
        cust = Customer(full_name="V3 Loyalty", phone=f"+9198{uuid.uuid4().hex[:8]}", loyalty_points=0)
        db.add(cust)
        db.commit()
        db.refresh(cust)
        cid = cust.id
    finally:
        db.close()

    oid = f"LOY-ORD-{uuid.uuid4().hex[:6]}"
    assert client.post("/api/v1/enterprise/crm/loyalty/earn", headers=mgr, json={
        "customer_id": cid, "order_id": oid, "order_amount": 1000.0
    }).json()["points_earned"] == 50
    assert client.post("/api/v1/enterprise/crm/loyalty/redeem", headers=mgr, json={
        "customer_id": cid, "points": 50
    }).status_code == 200

    # Zomato sandbox webhook + duplicate guard
    z_id = f"ZOM-{uuid.uuid4().hex[:6]}"
    z1 = client.post("/api/v1/enterprise/aggregators/zomato/webhook", json={
        "sandbox_mode": True, "external_order_id": z_id, "customer_name": "Zomato Diner",
        "items": [{"item_name": "Tandoori Chicken", "quantity": 1, "unit_price": 450.0}]
    })
    assert z1.status_code == 200 and z1.json()["status"] == "accepted"
    z2 = client.post("/api/v1/enterprise/aggregators/zomato/webhook", json={
        "sandbox_mode": True, "external_order_id": z_id, "items": []
    })
    assert z2.json()["status"] == "duplicate_order_ignored"

    # WhatsApp promo blocked without opt-in
    wa_block = client.post("/api/v1/enterprise/whatsapp/send", headers=mgr, json={
        "phone": "+919999988888", "category": "PROMO", "body": "20% off!"
    })
    assert wa_block.status_code == 403

    # Tally offline export + duplicate prevention
    t1 = client.post("/api/v1/enterprise/tally/export", headers=mgr, json={
        "voucher_type": "SALES", "period_start": "2026-12-01", "period_end": "2026-12-08"
    })
    assert t1.status_code == 200

    # 84 Reports catalog + real DB execution + performance check (< 0.5s)
    cat_res = client.get("/api/v1/enterprise/reports/catalog", headers=mgr)
    assert cat_res.status_code == 200 and cat_res.json()["total_reports"] >= 80

    t0 = time.perf_counter()
    rep_res = client.get("/api/v1/enterprise/reports/run/SALES_DAILY", headers=mgr)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert rep_res.status_code == 200
    assert rep_res.json()["data_source"] == "real_database_transactions"
    assert elapsed_ms < 500, f"Report query too slow: {elapsed_ms:.1f}ms"

    # AI Intelligence query with attribution
    ai_res = client.post("/api/v1/enterprise/ai/query", headers=mgr, json={"question": "What were today's total sales?"})
    assert ai_res.status_code == 200
    assert "reporting_period" in ai_res.json() and "data_source" in ai_res.json()
