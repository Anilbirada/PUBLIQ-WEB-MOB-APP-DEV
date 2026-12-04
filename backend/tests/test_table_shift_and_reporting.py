import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.models import RestaurantTable, Order, DepartmentInvoice, TableTransferHistory

client = TestClient(app)


def _staff_headers(role="WAITER", name="Steward Raju"):
    token = create_access_token({
        "sub": f"test-{role.lower()}-{uuid.uuid4().hex[:6]}",
        "role": role,
        "name": name,
    })
    return {"Authorization": f"Bearer {token}"}


def _customer_headers():
    token = create_access_token({
        "sub": f"cust-{uuid.uuid4().hex[:6]}",
        "phone": "+919999999999",
    })
    return {"Authorization": f"Bearer {token}"}


def _guest_headers():
    token = create_access_token({
        "sub": f"guest-{uuid.uuid4().hex[:6]}",
        "is_guest": True,
    })
    return {"Authorization": f"Bearer {token}"}


def _ensure_clean_tables(t_src="02", t_dst="04"):
    db = SessionLocal()
    try:
        for tnum in [t_src, t_dst]:
            tbl = db.query(RestaurantTable).filter(RestaurantTable.table_number == tnum).first()
            if tbl:
                tbl.is_occupied = False
                tbl.operational_status = "AVAILABLE"
                tbl.current_order_id = None
            # Cancel any leftover active test orders on these tables
            leftovers = db.query(Order).filter(
                Order.table_number == tnum,
                Order.order_status.notin_(["CANCELLED", "REJECTED", "COMPLETED"])
            ).all()
            for lo in leftovers:
                lo.order_status = "CANCELLED"
        db.commit()
    finally:
        db.close()


def test_customer_and_unauthenticated_blocked_from_table_shift():
    """Test Case 4: Customers, guests, and unauthenticated callers are strictly rejected."""
    res_unauth = client.post("/api/v1/waiter/tables/shift", json={
        "from_table_number": "02",
        "to_table_number": "04"
    })
    assert res_unauth.status_code == 401

    res_cust = client.post(
        "/api/v1/waiter/tables/shift",
        headers=_customer_headers(),
        json={"from_table_number": "02", "to_table_number": "04"}
    )
    assert res_cust.status_code == 403

    res_guest = client.post(
        "/api/v1/waiter/tables/shift",
        headers=_guest_headers(),
        json={"from_table_number": "02", "to_table_number": "04"}
    )
    assert res_guest.status_code == 403


def test_table_shift_e2e_billing_kds_bar_and_status_lifecycle():
    """Test Cases 1, 2, 3, 5, 6, 7: Full atomic shift, billing, KDS/Bar history, and 7-status transitions."""
    _ensure_clean_tables("02", "04")

    # 1. Create order on Table 02 with food + drinks
    create_res = client.post("/api/v1/waiter/orders/manual", json={
        "table_number": "02",
        "waiter_name": "Steward Raju",
        "customer_name": "Aarav Group",
        "items": [
            {"item_name": "Paneer Tikka Angara", "quantity": 2, "unit_price": 380.0, "is_alcohol": False},
            {"item_name": "Virgin Mojito", "quantity": 2, "unit_price": 210.0, "is_alcohol": True}
        ]
    })
    assert create_res.status_code == 200, create_res.text
    order_id = create_res.json()["order_id"]
    order_number = create_res.json()["order_number"]

    # Approve order for Kitchen & Bar
    app_res = client.post(f"/api/v1/waiter/orders/{order_id}/department-approval", json={
        "department": "BOTH",
        "action": "ACCEPT",
        "waiter_name": "Steward Raju"
    })
    assert app_res.status_code == 200

    # 2. Shift Table 02 -> Table 04 as Waiter
    shift_res = client.post(
        "/api/v1/waiter/tables/shift",
        headers=_staff_headers("WAITER", "Steward Raju"),
        json={
            "from_table_number": "02",
            "to_table_number": "04",
            "reason": "Friends joined — moved to 4+ seater",
            "guest_count": 4
        }
    )
    assert shift_res.status_code == 200, shift_res.text
    sdata = shift_res.json()
    assert sdata["from_table_number"] == "02"
    assert sdata["to_table_number"] == "04"
    assert sdata["food_items_count"] == 2
    assert sdata["drink_items_count"] == 2
    assert sdata["transferred_amount"] > 0

    # Verify Table 02 is AVAILABLE and Table 04 is OCCUPIED
    tables_res = client.get("/api/v1/waiter/tables").json()
    t02 = next(t for t in tables_res if t["table_number"] == "02")
    t04 = next(t for t in tables_res if t["table_number"] == "04")
    assert t02["status"] == "AVAILABLE"
    assert t02["is_occupied"] is False
    assert t04["status"] == "OCCUPIED"
    assert t04["active_order_id"] == order_id

    # Verify duplicate transfer from Table 02 is prevented
    dup_res = client.post(
        "/api/v1/waiter/tables/shift",
        headers=_staff_headers("WAITER", "Steward Raju"),
        json={"from_table_number": "02", "to_table_number": "04"}
    )
    assert dup_res.status_code == 400

    # 3. Verify running bill is on Table 04
    bill_prev = client.get("/api/v1/waiter/bills/preview/04")
    assert bill_prev.status_code == 200
    assert bill_prev.json()["order_id"] == order_id

    # 4. Verify KDS History & Date-Wise Reporting shows Table 04
    for dr in ["today", "this_week", "this_month"]:
        kds_hist = client.get(f"/api/v1/admin/operations/kot/history?date_range={dr}")
        assert kds_hist.status_code == 200
        k_orders = kds_hist.json()["orders"]
        match = next((o for o in k_orders if o["order_id"] == order_id), None)
        assert match is not None
        assert match["table_number"] == "04"

    # 5. Verify Bar History & Date-Wise Reporting shows Table 04
    for dr in ["daily", "weekly", "monthly"]:
        bar_hist = client.get(f"/api/v1/admin/operations/bar/history?date_range={dr}")
        assert bar_hist.status_code == 200
        b_orders = bar_hist.json()["orders"]
        match = next((o for o in b_orders if o["order_id"] == order_id), None)
        assert match is not None
        assert match["table_number"] == "04"

    # 6. Payment Pending -> Payment Completed -> Released -> Available transitions
    client.post("/api/v1/waiter/tables/04/status", json={"status": "PAYMENT_PENDING"})
    t04_pp = next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")
    assert t04_pp["status"] == "PAYMENT_PENDING"

    settle_res = client.post("/api/v1/waiter/payments/settle", json={
        "table_number": "04",
        "order_id": order_id,
        "payment_mode": "CASH",
        "waiter_name": "Steward Raju"
    })
    assert settle_res.status_code == 200
    t04_pc = next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")
    assert t04_pc["status"] == "PAYMENT_COMPLETED"

    client.post("/api/v1/waiter/tables/04/status", json={"status": "RELEASED"})
    t04_rel = next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")
    assert t04_rel["status"] == "RELEASED"

    client.post("/api/v1/waiter/tables/04/status", json={"status": "AVAILABLE"})
    t04_av = next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")
    assert t04_av["status"] == "AVAILABLE"

    # Also verify RESERVED & UNAVAILABLE
    client.post("/api/v1/waiter/tables/04/status", json={"status": "RESERVED"})
    assert next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")["status"] == "RESERVED"

    client.post("/api/v1/waiter/tables/04/status", json={"status": "UNAVAILABLE"})
    assert next(t for t in client.get("/api/v1/waiter/tables").json() if t["table_number"] == "04")["status"] == "UNAVAILABLE"

    # Cleanup
    _ensure_clean_tables("02", "04")
