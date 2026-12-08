import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.models import Restaurant, Outlet, RestaurantTable, TableQrToken, DiningArea, Employee, Order, OrderItem, KitchenStation, TaxConfiguration

client = TestClient(app)


@pytest.fixture(autouse=True, scope="module")
def cleanup_saas_test_tenants():
    yield
    db = SessionLocal()
    try:
        test_rests = db.query(Restaurant).filter(
            Restaurant.name.in_(["Bistro Alpha", "Cafe Beta", "Reset Test Cafe"])
        ).all()
        for r in test_rests:
            outlets = db.query(Outlet).filter(Outlet.restaurant_id == r.id).all()
            for o in outlets:
                for t in db.query(RestaurantTable).filter(RestaurantTable.outlet_id == o.id).all():
                    db.query(TableQrToken).filter(TableQrToken.table_id == t.id).delete()
                db.query(RestaurantTable).filter(RestaurantTable.outlet_id == o.id).delete()
                db.query(DiningArea).filter(DiningArea.outlet_id == o.id).delete()
                db.query(KitchenStation).filter(KitchenStation.outlet_id == o.id).delete()
                db.query(TaxConfiguration).filter(TaxConfiguration.outlet_id == o.id).delete()
                for ord_obj in db.query(Order).filter(Order.outlet_id == o.id).all():
                    db.query(OrderItem).filter(OrderItem.order_id == ord_obj.id).delete()
                db.query(Order).filter(Order.outlet_id == o.id).delete()
                db.query(Employee).filter(Employee.outlet_id == o.id).delete()
            db.query(Outlet).filter(Outlet.restaurant_id == r.id).delete()
            db.delete(r)
        db.commit()
    finally:
        db.close()


def test_saas_01_onboarding_tenant_isolation_and_first_transaction():
    # 1. Onboard Restaurant A
    email_a = f"owner-a-{uuid.uuid4().hex[:6]}@bistro.test"
    res_a = client.post("/api/v1/saas/onboarding/register", json={
        "restaurant_name": "Bistro Alpha",
        "owner_name": "Owner Alpha",
        "owner_email": email_a,
        "owner_phone": "+919100000001",
        "password": "StrongPassword123",
        "initial_tables": 4,
        "currency": "INR",
        "timezone_name": "Asia/Kolkata",
    })
    assert res_a.status_code == 200, res_a.text
    a_data = res_a.json()
    rest_a = a_data["restaurant_id"]
    tok_a = a_data["access_token"]
    first_table_a = a_data["tables_created"][0]

    # 2. Onboard Restaurant B
    email_b = f"owner-b-{uuid.uuid4().hex[:6]}@cafe.test"
    res_b = client.post("/api/v1/saas/onboarding/register", json={
        "restaurant_name": "Cafe Beta",
        "owner_name": "Owner Beta",
        "owner_email": email_b,
        "owner_phone": "+919100000002",
        "password": "StrongPassword456",
        "initial_tables": 3,
    })
    assert res_b.status_code == 200
    rest_b = res_b.json()["restaurant_id"]
    tok_b = res_b.json()["access_token"]

    # 3. Tenant Isolation: Owner A cannot access or modify Restaurant B
    assert client.get(f"/api/v1/saas/settings/{rest_b}", headers={"Authorization": f"Bearer {tok_a}"}).status_code == 403
    assert client.put(f"/api/v1/saas/settings/{rest_b}", headers={"Authorization": f"Bearer {tok_a}"}, json={"restaurant_name": "Hacked"}).status_code == 403
    assert client.get(f"/api/v1/saas/tenants/{rest_b}/summary", headers={"Authorization": f"Bearer {tok_a}"}).status_code == 403

    # 4. Owner A updates its own configurable business settings
    upd = client.put(
        f"/api/v1/saas/settings/{rest_a}",
        headers={"Authorization": f"Bearer {tok_a}"},
        json={"upi_id": "bistroalpha@ybl", "invoice_footer": "Visit Bistro Alpha Again!"},
    )
    assert upd.status_code == 200
    assert upd.json()["upi_id"] == "bistroalpha@ybl"

    # 5. Complete first transaction on newly onboarded Restaurant A's table
    ord_res = client.post(
        "/api/v1/waiter/orders/manual",
        headers={"Authorization": f"Bearer {tok_a}"},
        json={
            "table_number": first_table_a,
            "outlet_id": a_data["outlet_id"],
            "customer_name": "First Tenant Diner",
            "customer_phone": "+919888877777",
            "items": [{"item_name": "Signature Pasta", "quantity": 2, "unit_price": 400.0, "is_alcohol": False}],
        },
    )
    assert ord_res.status_code == 200, ord_res.text

    sum_a = client.get(f"/api/v1/saas/tenants/{rest_a}/summary", headers={"Authorization": f"Bearer {tok_a}"})
    assert sum_a.status_code == 200
    assert sum_a.json()["orders_count"] >= 1
    assert sum_a.json()["total_revenue"] > 0

    # Restaurant B still has 0 orders (strict isolation)
    sum_b = client.get(f"/api/v1/saas/tenants/{rest_b}/summary", headers={"Authorization": f"Bearer {tok_b}"})
    assert sum_b.status_code == 200
    assert sum_b.json()["orders_count"] == 0


def test_saas_02_platform_admin_governance_and_password_reset():
    plat_tok = create_access_token({"sub": "plat-1", "role": "PLATFORM_ADMIN", "name": "Platform Admin"})
    plat_hdr = {"Authorization": f"Bearer {plat_tok}"}

    tenants_res = client.get("/api/v1/saas/platform/tenants", headers=plat_hdr)
    assert tenants_res.status_code == 200
    assert tenants_res.json()["total_tenants"] >= 1
    first_rest_id = tenants_res.json()["tenants"][0]["restaurant_id"]

    # Platform admin cannot casually read tenant summary without auditable support flow
    assert client.get(f"/api/v1/saas/tenants/{first_rest_id}/summary", headers=plat_hdr).status_code == 403

    # Auditable support access log
    sup_res = client.post("/api/v1/saas/platform/support-access", headers=plat_hdr, json={
        "restaurant_id": first_rest_id, "reason": "Customer requested GST invoice help"
    })
    assert sup_res.status_code == 200

    # Platform health
    assert client.get("/api/v1/saas/platform/health", headers=plat_hdr).status_code == 200

    # Password reset flow
    email = f"pwreset-{uuid.uuid4().hex[:6]}@publiq.test"
    reg = client.post("/api/v1/saas/onboarding/register", json={
        "restaurant_name": "Reset Test Cafe",
        "owner_name": "Reset Owner",
        "owner_email": email,
        "owner_phone": "+919100000099",
        "password": "OldPassword123",
    })
    assert reg.status_code == 200

    req_res = client.post("/api/v1/auth/password-reset/request", json={"identifier": email})
    assert req_res.status_code == 200
    code = req_res.json()["reset_code_debug"]

    conf_res = client.post("/api/v1/auth/password-reset/confirm", json={
        "identifier": email, "code": code, "new_password": "NewStrongPassword999"
    })
    assert conf_res.status_code == 200
