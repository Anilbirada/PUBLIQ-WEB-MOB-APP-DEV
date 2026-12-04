import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.models import RestaurantTable, Order, OrderItem, MenuItem, Outlet

client = TestClient(app)


def _staff_headers(role="WAITER", name="Steward Raju"):
    token = create_access_token({
        "sub": f"test-{role.lower()}-{uuid.uuid4().hex[:6]}",
        "role": role,
        "name": name,
    })
    return {"Authorization": f"Bearer {token}"}


def _reset_tables(*table_numbers: str):
    db = SessionLocal()
    try:
        for tnum in table_numbers:
            tbl = db.query(RestaurantTable).filter(RestaurantTable.table_number == tnum).first()
            if tbl:
                tbl.is_occupied = False
                tbl.operational_status = "AVAILABLE"
                tbl.current_order_id = None
                tbl.active_session_id = None
            leftovers = db.query(Order).filter(
                Order.table_number == tnum,
                Order.order_status.notin_(["CANCELLED", "REJECTED", "COMPLETED"]),
            ).all()
            for o in leftovers:
                o.order_status = "COMPLETED"
                o.payment_status = "PAID"
        db.commit()
    finally:
        db.close()


def _get_food_and_bar_items():
    db = SessionLocal()
    try:
        food = db.query(MenuItem).filter(
            MenuItem.is_available == True,
            MenuItem.is_alcohol == False,
        ).first()
        bar = db.query(MenuItem).filter(
            MenuItem.is_available == True,
            MenuItem.is_alcohol == True,
        ).first()
        outlet = db.query(Outlet).first()
        assert food is not None, "Expected at least 1 food MenuItem in DB"
        assert bar is not None, "Expected at least 1 beverage MenuItem in DB"
        return (
            {
                "menu_item_id": food.id,
                "item_name": food.name,
                "unit_price": float(getattr(food, "base_price", None) or 350.0),
                "is_alcohol": False,
            },
            {
                "menu_item_id": bar.id,
                "item_name": bar.name,
                "unit_price": float(getattr(bar, "base_price", None) or 250.0),
                "is_alcohol": True,
            },
            outlet.id if outlet else "default-outlet",
        )
    finally:
        db.close()


def _place_waiter_order(table_number: str, customer_name: str, customer_phone: str, items: list):
    res = client.post(
        "/api/v1/waiter/orders/manual",
        headers=_staff_headers(),
        json={
            "table_number": table_number,
            "customer_name": customer_name,
            "customer_phone": customer_phone,
            "waiter_name": "Steward Raju",
            "items": items,
        },
    )
    assert res.status_code == 200, f"Order placement failed: {res.text}"
    return res.json()


def test_01_six_customers_multi_order_persistence():
    """6 customers place orders at Table 02; all 6 persist in DB under one dining_session_id."""
    _reset_tables("02")
    food, bar, _ = _get_food_and_bar_items()

    customers = [
        ("Customer 1", "+919000000001", [{**food, "quantity": 2}]),
        ("Customer 2", "+919000000002", [{**food, "quantity": 1}]),
        ("Customer 3", "+919000000003", [{**bar, "quantity": 2}]),
        ("Customer 4", "+919000000004", [{**food, "quantity": 1}]),
        ("Customer 5", "+919000000005", [{**bar, "quantity": 2}]),
        ("Customer 6", "+919000000006", [{**food, "quantity": 1}]),
    ]
    order_ids = []
    for cname, cphone, items in customers:
        data = _place_waiter_order("02", cname, cphone, items)
        order_ids.append(data["order_id"])

    assert len(set(order_ids)) == 6

    db = SessionLocal()
    try:
        db_orders = db.query(Order).filter(Order.id.in_(order_ids)).all()
        assert len(db_orders) == 6
        session_ids = {o.dining_session_id for o in db_orders}
        assert len(session_ids) == 1 and None not in session_ids
    finally:
        db.close()
        _reset_tables("02")


def test_02_multi_round_ordering_appends_not_overwrites():
    """Multiple ordering rounds at the same table append without overwriting previous orders."""
    _reset_tables("02")
    food, bar, _ = _get_food_and_bar_items()

    r1 = _place_waiter_order("02", "Round Guest", "+919888888801", [{**food, "quantity": 1}])
    r2 = _place_waiter_order("02", "Round Guest", "+919888888801", [{**bar, "quantity": 2}])
    r3 = _place_waiter_order("02", "Round Guest", "+919888888801", [{**food, "quantity": 1}])

    detail_res = client.get("/api/v1/waiter/tables/02", headers=_staff_headers())
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["total_orders"] == 3
    assert len(detail["previous_orders"]) == 2
    assert len(detail["current_orders"]) == 1
    assert [o["order_id"] for o in detail["all_orders"]] == [r1["order_id"], r2["order_id"], r3["order_id"]]
    _reset_tables("02")


def test_03_session_restore_after_refresh_simulation():
    """Simulated browser refresh restores all previous & current orders from DB."""
    _reset_tables("02")
    food, bar, _ = _get_food_and_bar_items()

    _place_waiter_order("02", "Aarav", "+919777777701", [{**food, "quantity": 2}])
    _place_waiter_order("02", "Meera", "+919777777702", [{**bar, "quantity": 1}])

    # Fresh API calls (simulating full browser reload)
    fresh_client = TestClient(app)
    tables_res = fresh_client.get("/api/v1/waiter/tables", headers=_staff_headers())
    assert tables_res.status_code == 200
    t02 = next(t for t in tables_res.json() if t["table_number"] == "02")
    assert t02["total_orders"] == 2
    assert t02["total_customers"] == 2
    assert t02["dining_session_id"] is not None

    cust_res = fresh_client.get("/api/v1/customers/orders/by-phone", params={"phone": "+919777777701"})
    assert cust_res.status_code == 200
    assert cust_res.json()["total_orders_found"] >= 1
    _reset_tables("02")


def test_04_waiter_portal_history_and_totals():
    """Waiter portal returns consolidated food/drink counts, running bill, and customer list."""
    _reset_tables("02")
    food, bar, _ = _get_food_and_bar_items()

    _place_waiter_order("02", "Guest One", "+919666666601", [{**food, "quantity": 2}])
    _place_waiter_order("02", "Guest Two", "+919666666602", [{**bar, "quantity": 3}])

    detail = client.get("/api/v1/waiter/tables/02", headers=_staff_headers()).json()
    assert detail["food_items_count"] == 2
    assert detail["beverage_items_count"] == 3
    assert detail["total_customers"] == 2
    assert detail["running_bill_amount"] > 0
    _reset_tables("02")


def test_05_kds_persistence_for_food_orders():
    """KDS restores all food orders from DB across multiple customers."""
    _reset_tables("02")
    food, _, _ = _get_food_and_bar_items()

    o1 = _place_waiter_order("02", "KDS Guest 1", "+919555555501", [{**food, "quantity": 1}])
    o2 = _place_waiter_order("02", "KDS Guest 2", "+919555555502", [{**food, "quantity": 2}])

    kot_res = client.get("/api/v1/admin/operations/kot/tickets")
    assert kot_res.status_code == 200
    ticket_ids = {t["order_id"] for t in kot_res.json()}
    assert o1["order_id"] in ticket_ids
    assert o2["order_id"] in ticket_ids
    _reset_tables("02")


def test_06_bar_persistence_for_beverage_orders():
    """Bar Admin restores all beverage orders from DB across multiple customers."""
    _reset_tables("02")
    _, bar, _ = _get_food_and_bar_items()

    o1 = _place_waiter_order("02", "Bar Guest 1", "+919444444401", [{**bar, "quantity": 1}])
    o2 = _place_waiter_order("02", "Bar Guest 2", "+919444444402", [{**bar, "quantity": 2}])

    bar_res = client.get("/api/v1/admin/operations/bar/tickets")
    assert bar_res.status_code == 200
    ticket_ids = {t["order_id"] for t in bar_res.json()}
    assert o1["order_id"] in ticket_ids
    assert o2["order_id"] in ticket_ids
    _reset_tables("02")


def test_07_consolidated_billing_and_strict_release_protection():
    """Billing consolidates all session orders, blocks release while unpaid, and allows release after settle."""
    _reset_tables("02")
    food, bar, _ = _get_food_and_bar_items()

    _place_waiter_order("02", "Bill Guest 1", "+919333333301", [{**food, "quantity": 2}])
    _place_waiter_order("02", "Bill Guest 2", "+919333333302", [{**bar, "quantity": 1}])

    # 1. Consolidated bill preview includes both food and beverage items
    preview = client.get("/api/v1/waiter/bills/preview/02", headers=_staff_headers())
    assert preview.status_code == 200
    assert len(preview.json()["items"]) == 2

    dept_preview = client.get("/api/v1/waiter/bills/department-preview/02", headers=_staff_headers())
    assert dept_preview.status_code == 200
    assert dept_preview.json()["combined_summary"]["food_total"] > 0
    assert dept_preview.json()["combined_summary"]["beverage_total"] > 0

    # 2. Strict Table Release Protection blocks AVAILABLE / RELEASED while unpaid
    rel_waiter = client.post(
        "/api/v1/waiter/tables/02/status",
        headers=_staff_headers(),
        json={"status": "AVAILABLE"},
    )
    assert rel_waiter.status_code == 400

    db = SessionLocal()
    try:
        tbl = db.query(RestaurantTable).filter(RestaurantTable.table_number == "02").first()
        tbl_id = tbl.id
    finally:
        db.close()

    rel_admin = client.post(
        "/api/v1/admin/management/tables/status",
        json={"table_id": tbl_id, "status": "AVAILABLE"},
    )
    assert rel_admin.status_code == 400

    # 3. Settle all session orders, then release succeeds
    settle_res = client.post(
        "/api/v1/waiter/payments/settle",
        headers=_staff_headers(),
        json={"table_number": "02", "payment_mode": "UPI", "waiter_name": "Steward Raju"},
    )
    assert settle_res.status_code == 200
    assert settle_res.json()["settled_orders_count"] == 2

    rel_after = client.post(
        "/api/v1/waiter/tables/02/status",
        headers=_staff_headers(),
        json={"status": "AVAILABLE"},
    )
    assert rel_after.status_code == 200
    _reset_tables("02")


def test_08_database_verification_fields():
    """Every order row in DB stores dining_session_id, customer info, timestamps, and items."""
    _reset_tables("02")
    food, _, _ = _get_food_and_bar_items()

    res = _place_waiter_order("02", "DB Verify", "+919222222201", [{**food, "quantity": 2}])
    oid = res["order_id"]

    db = SessionLocal()
    try:
        order = db.query(Order).filter(Order.id == oid).first()
        assert order is not None
        assert order.dining_session_id is not None
        assert order.table_number == "02"
        assert order.customer_name == "DB Verify"
        assert order.customer_phone == "+919222222201"
        assert order.created_at is not None
        items = db.query(OrderItem).filter(OrderItem.order_id == oid).all()
        assert len(items) == 1
        assert items[0].quantity == 2
        assert items[0].total_price > 0
    finally:
        db.close()
        _reset_tables("02")


def test_09_table_shift_preserves_all_orders_and_session():
    """Shifting Table 02 -> Table 04 preserves all orders, dining_session_id, and consolidated bill."""
    _reset_tables("02", "04")
    food, bar, _ = _get_food_and_bar_items()

    o1 = _place_waiter_order("02", "Shift Guest 1", "+919111111101", [{**food, "quantity": 1}])
    o2 = _place_waiter_order("02", "Shift Guest 2", "+919111111102", [{**bar, "quantity": 1}])

    shift_res = client.post(
        "/api/v1/waiter/tables/shift",
        headers=_staff_headers(),
        json={
            "from_table_number": "02",
            "to_table_number": "04",
            "reason": "Party grew larger",
            "waiter_name": "Steward Raju",
        },
    )
    assert shift_res.status_code == 200, shift_res.text

    t04_detail = client.get("/api/v1/waiter/tables/04", headers=_staff_headers()).json()
    assert t04_detail["total_orders"] == 2
    moved_ids = {o["order_id"] for o in t04_detail["all_orders"]}
    assert o1["order_id"] in moved_ids
    assert o2["order_id"] in moved_ids

    preview_04 = client.get("/api/v1/waiter/bills/preview/04", headers=_staff_headers())
    assert preview_04.status_code == 200
    assert len(preview_04.json()["items"]) == 2
    _reset_tables("02", "04")
