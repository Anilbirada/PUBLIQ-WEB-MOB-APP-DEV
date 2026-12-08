import uuid
from datetime import timedelta
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.models import (
    Restaurant, Outlet, RestaurantTable, TableQrToken, DiningArea, Employee,
    Order, OrderItem, KitchenStation, TaxConfiguration, Expense,
    RawMaterial, Supplier, PurchaseOrder,
)

client = TestClient(app)


@pytest.fixture(autouse=True, scope="module")
def cleanup_commercial_tenants():
    yield
    db = SessionLocal()
    try:
        names = ["Bengaluru Bistro", "Mysuru Cafe", "Hyderabad Bar"]
        for r in db.query(Restaurant).filter(Restaurant.name.in_(names)).all():
            for o in db.query(Outlet).filter(Outlet.restaurant_id == r.id).all():
                for t in db.query(RestaurantTable).filter(RestaurantTable.outlet_id == o.id).all():
                    db.query(TableQrToken).filter(TableQrToken.table_id == t.id).delete()
                db.query(RestaurantTable).filter(RestaurantTable.outlet_id == o.id).delete()
                db.query(DiningArea).filter(DiningArea.outlet_id == o.id).delete()
                db.query(KitchenStation).filter(KitchenStation.outlet_id == o.id).delete()
                db.query(TaxConfiguration).filter(TaxConfiguration.outlet_id == o.id).delete()
                db.query(Expense).filter(Expense.outlet_id == o.id).delete()
                for ord_obj in db.query(Order).filter(Order.outlet_id == o.id).all():
                    db.query(OrderItem).filter(OrderItem.order_id == ord_obj.id).delete()
                db.query(Order).filter(Order.outlet_id == o.id).delete()
                db.query(Employee).filter(Employee.outlet_id == o.id).delete()
            db.query(Outlet).filter(Outlet.restaurant_id == r.id).delete()
            db.delete(r)
        db.commit()
    finally:
        db.close()


def test_phase2_production_auth_bypasses_disabled_and_deactivated_blocked(monkeypatch):
    # Simulate production mode
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")

    # 1. Default role auto-detection bypass MUST fail in production
    res_bypass = client.post("/api/v1/auth/universal-login", json={
        "identifier": "super_admin",
        "password": "admin123",
        "target_role": "SUPER_ADMIN",
    })
    assert res_bypass.status_code == 401

    # 2. Waiter PIN auto-provisioning MUST fail in production for unknown PIN
    res_pin = client.post("/api/v1/waiter/auth/login", json={"pin_code": "0001"})
    assert res_pin.status_code == 401

    # 3. Deactivated employee MUST be rejected (403) and never auto-reactivated
    db = SessionLocal()
    emp_id = str(uuid.uuid4())
    pin = f"9{uuid.uuid4().hex[:3]}"
    try:
        outlet = db.query(Outlet).first()
        emp = Employee(
            id=emp_id,
            outlet_id=outlet.id,
            name="Deactivated Test Waiter",
            email=f"deact-{uuid.uuid4().hex[:6]}@publiq.test",
            phone=f"+919000{uuid.uuid4().hex[:6]}",
            role="WAITER",
            pin_code=pin,
            is_active=False,
        )
        db.add(emp)
        db.commit()
    finally:
        db.close()

    res_deact = client.post("/api/v1/waiter/auth/login", json={"pin_code": pin})
    assert res_deact.status_code == 403

    # 4. Expired token MUST be rejected (401)
    expired = create_access_token({"sub": "x", "role": "MANAGER"}, expires_delta=timedelta(seconds=-10))
    assert client.get("/api/v1/enterprise/reports/catalog", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    # 5. OTP response in production MUST NOT expose otp_debug
    otp_res = client.post("/api/v1/customers/send-otp", json={"phone": f"+9198{uuid.uuid4().hex[:8]}"})
    if otp_res.status_code == 200:
        assert "otp_debug" not in otp_res.json()


def test_phase3_and_phase6_three_tenants_isolation_and_all_84_reports():
    # Onboard 3 independent restaurants
    tenants = {}
    for name in ["Bengaluru Bistro", "Mysuru Cafe", "Hyderabad Bar"]:
        r = client.post("/api/v1/saas/onboarding/register", json={
            "restaurant_name": name,
            "owner_name": f"Owner {name}",
            "owner_email": f"{name.lower().replace(' ', '-')}-{uuid.uuid4().hex[:5]}@test.com",
            "owner_phone": "+919800000000",
            "password": "StrongPassword123",
            "initial_tables": 3,
        })
        assert r.status_code == 200, r.text
        tenants[name] = r.json()

    a, b, c = tenants["Bengaluru Bistro"], tenants["Mysuru Cafe"], tenants["Hyderabad Bar"]

    # Add a PAID order + Expense ONLY to Restaurant A (Bengaluru Bistro)
    db = SessionLocal()
    try:
        db.add(Order(
            outlet_id=a["outlet_id"],
            order_number=f"A-{uuid.uuid4().hex[:6]}",
            dining_channel="DINE_IN",
            table_number=a["tables_created"][0],
            subtotal=1000.0,
            cgst=25.0,
            sgst=25.0,
            final_amount=1050.0,
            order_status="SERVED",
            payment_status="PAID",
        ))
        db.add(Expense(
            outlet_id=a["outlet_id"],
            title="Bistro Gas",
            category="UTILITIES",
            amount=200.0,
            paid_to="Bharat Gas Agency",
            expense_date="2026-12-08",
        ))
        db.commit()
    finally:
        db.close()

    # Cross-outlet check: Cashier in Outlet A cannot query Outlet B or missing-outlet-context
    cashier_a = create_access_token({"sub": "c-a", "role": "CASHIER", "name": "Cashier A", "outlet_id": a["outlet_id"]})
    assert client.get(f"/api/v1/enterprise/bar/analytics?outlet_id={b['outlet_id']}", headers={"Authorization": f"Bearer {cashier_a}"}).status_code == 403

    no_outlet_mgr = create_access_token({"sub": "m-x", "role": "MANAGER", "name": "No Outlet"})
    assert client.get(f"/api/v1/enterprise/bar/analytics?outlet_id={a['outlet_id']}", headers={"Authorization": f"Bearer {no_outlet_mgr}"}).status_code == 403

    # Verify ALL 84 reports in catalog execute cleanly on Restaurant C (0 sales -> ₹0, 0 cross-tenant expense leak!)
    tok_c = c["access_token"]
    cat = client.get("/api/v1/enterprise/reports/catalog", headers={"Authorization": f"Bearer {tok_c}"}).json()
    assert cat["total_reports"] >= 84
    for rep in cat["reports"]:
        rr = client.get(
            f"/api/v1/enterprise/reports/run/{rep['code']}?outlet_id={c['outlet_id']}",
            headers={"Authorization": f"Bearer {tok_c}"},
        )
        assert rr.status_code == 200, f"Report {rep['code']} failed: {rr.text}"
        body = rr.json()
        assert body["data_source"] == "real_database_transactions"
        if rep["code"].startswith(("SALES_", "FIN_", "GST_")):
            assert body["summary"]["net_revenue"] == 0.0
            assert body["summary"]["expenses"] == 0.0

    # Verify CSV export on Restaurant A shows exact 1050 revenue & 200 expense
    rep_a = client.get(
        f"/api/v1/enterprise/reports/run/FIN_GROSS_PROFIT?outlet_id={a['outlet_id']}",
        headers={"Authorization": f"Bearer {a['access_token']}"},
    ).json()
    assert rep_a["summary"]["net_revenue"] == 1050.0
    assert rep_a["summary"]["expenses"] == 200.0
    assert rep_a["summary"]["gross_profit"] == 850.0

    csv_a = client.get(
        f"/api/v1/enterprise/reports/run/SALES_DAILY?outlet_id={a['outlet_id']}&export_format=csv",
        headers={"Authorization": f"Bearer {a['access_token']}"},
    )
    assert csv_a.status_code == 200 and "text/csv" in csv_a.headers["content-type"]


def test_phase8_scenario3_procurement_grn_and_vendor_payment():
    mgr = create_access_token({"sub": "mgr-1", "role": "MANAGER", "name": "Vikram GM", "outlet_id": "default-outlet"})
    hdr = {"Authorization": f"Bearer {mgr}"}

    db = SessionLocal()
    try:
        mat = RawMaterial(
            outlet_id="default-outlet",
            sku=f"PROC-{uuid.uuid4().hex[:6].upper()}",
            name=f"Proc Paneer {uuid.uuid4().hex[:4]}",
            category="DAIRY",
            unit="KG",
            current_stock=2.0,
            min_reorder_level=5.0,
            cost_per_unit=320.0,
        )
        sup = Supplier(
            outlet_id="default-outlet",
            name=f"Dairy Vendor {uuid.uuid4().hex[:4]}",
            phone="+919845000000",
        )
        db.add_all([mat, sup])
        db.flush()
        po = PurchaseOrder(
            outlet_id="default-outlet",
            supplier_id=sup.id,
            po_number=f"PO-{uuid.uuid4().hex[:6].upper()}",
            order_date="2026-12-08",
            total_amount=3200.0,
            status="APPROVED",
        )
        db.add(po)
        db.commit()
        mat_id, sup_id, po_id = mat.id, sup.id, po.id
    finally:
        db.close()

    # 1. Requisition -> Approve
    req = client.post("/api/v1/enterprise/procurement/requisitions", headers=hdr, json={
        "outlet_id": "default-outlet",
        "items": [{"raw_material_id": mat_id, "quantity": 10, "estimated_cost": 3200}],
    })
    assert req.status_code == 200
    assert client.post(f"/api/v1/enterprise/procurement/requisitions/{req.json()['id']}/approve", headers=hdr).status_code == 200

    # 2. Partial GRN (receive 10 KG)
    grn = client.post(f"/api/v1/enterprise/procurement/purchase-orders/{po_id}/grn", headers=hdr, json={
        "is_partial": False,
        "invoice_number": f"SUPINV-{uuid.uuid4().hex[:5]}",
        "invoice_amount": 3200.0,
        "items": [{"raw_material_id": mat_id, "quantity_received": 10.0, "unit_cost": 320.0}],
    })
    assert grn.status_code == 200

    # 3. Vendor payment + Ledger balance
    assert client.post("/api/v1/enterprise/procurement/vendor-payments", headers=hdr, json={
        "supplier_id": sup_id, "po_id": po_id, "amount": 2000.0, "payment_mode": "UPI"
    }).status_code == 200

    ledger = client.get(f"/api/v1/enterprise/procurement/suppliers/{sup_id}/ledger", headers=hdr)
    assert ledger.status_code == 200
    assert ledger.json()["total_billed"] == 3200.0
    assert ledger.json()["total_paid"] == 2000.0
    assert ledger.json()["outstanding_balance"] == 1200.0
