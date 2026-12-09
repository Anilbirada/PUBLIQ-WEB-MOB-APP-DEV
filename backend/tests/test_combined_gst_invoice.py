import os
import sys
import uuid
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.core.database import SessionLocal
from app.models import (
    Order,
    OrderItem,
    PosBill,
    DepartmentInvoice,
    MenuCategory,
    MenuItem,
)
from app.core.outlet_helper import get_or_create_primary_outlet


def _create_test_order(db, items_spec, paid=False, table_number="99"):
    outlet = get_or_create_primary_outlet(db)
    cat = db.query(MenuCategory).first()
    menu_item = db.query(MenuItem).first()

    order_id = str(uuid.uuid4())
    subtotal = round(sum(sp["qty"] * sp["price"] for sp in items_spec), 2)
    order = Order(
        id=order_id,
        order_number=f"TEST-{str(uuid.uuid4())[:6].upper()}",
        outlet_id=outlet.id,
        table_number=table_number,
        customer_name="GST Test Guest",
        customer_phone="9999999999",
        dining_channel="DINE_IN",
        order_status="SERVED",
        subtotal=subtotal,
        cgst=round(subtotal * 0.025, 2),
        sgst=round(subtotal * 0.025, 2),
        final_amount=round(subtotal * 1.05, 2),
        payment_status="PAID" if paid else "PENDING",
        payment_method="UPI" if paid else "CASH",
    )
    db.add(order)
    db.flush()

    for sp in items_spec:
        db.add(
            OrderItem(
                id=str(uuid.uuid4()),
                order_id=order.id,
                item_id=menu_item.id,
                item_name=sp["name"],
                quantity=sp["qty"],
                unit_price=sp["price"],
                total_price=round(sp["qty"] * sp["price"], 2),
                department=sp["dept"],
                kitchen_station="BAR" if sp["dept"] == "BEVERAGE" else "MAIN_KITCHEN",
                item_status="SERVED",
            )
        )
    db.commit()
    return order.id


def _cleanup_order(db, order_id):
    db.query(DepartmentInvoice).filter(DepartmentInvoice.order_id == order_id).delete()
    db.query(PosBill).filter(PosBill.order_id == order_id).delete()
    db.query(OrderItem).filter(OrderItem.order_id == order_id).delete()
    db.query(Order).filter(Order.id == order_id).delete()
    db.commit()


def test_combined_food_and_bar_gst_invoice_and_reprint():
    with SessionLocal() as db:
        order_id = _create_test_order(
            db,
            [
                {"name": "Paneer Pakoda", "qty": 1, "price": 210.0, "dept": "FOOD"},
                {"name": "Budweiser Magnum (650ml)", "qty": 1, "price": 340.0, "dept": "BEVERAGE"},
                {"name": "Kingfisher Ultra (500ml)", "qty": 3, "price": 191.67, "dept": "BEVERAGE"},
            ],
            paid=False,
        )
        # Adjust exact bar subtotal to 915.00 (210 + 915 = 1125)
        bar_items = db.query(OrderItem).filter(OrderItem.order_id == order_id, OrderItem.department == "BEVERAGE").all()
        bar_items[1].unit_price = 191.6667
        bar_items[1].total_price = 575.0
        db.commit()

    try:
        with TestClient(app) as client:
            res1 = client.post(
                "/api/v1/waiter/bills/generate-invoice",
                json={"order_id": order_id, "table_number": "99", "discount_pct": 0, "waiter_name": "Test Cashier"},
            )
            assert res1.status_code == 200
            inv = res1.json()
            assert inv["invoice_type"] == "COMBINED_GST"
            assert inv["already_exists"] is False
            assert inv["food_subtotal"] == 210.0
            assert inv["bar_subtotal"] == 915.0
            assert inv["subtotal"] == 1125.0
            assert inv["cgst"] == 28.12
            assert inv["sgst"] == 28.12
            assert inv["grand_total"] == 1181.24
            assert inv["payment_status"] == "UNPAID"
            assert inv["balance_due"] == 1181.24
            assert len(inv["food_items"]) == 1
            assert len(inv["bar_items"]) == 2
            assert inv["internal_department_split"]["food"]["subtotal"] == 210.0
            assert inv["internal_department_split"]["bar"]["subtotal"] == 915.0

            # Duplicate click / reprint must return exact same invoice number
            res2 = client.post(
                "/api/v1/waiter/bills/generate-invoice",
                json={"order_id": order_id, "table_number": "99", "discount_pct": 0, "waiter_name": "Test Cashier"},
            )
            assert res2.status_code == 200
            inv2 = res2.json()
            assert inv2["already_exists"] is True
            assert inv2["invoice_number"] == inv["invoice_number"]
    finally:
        with SessionLocal() as db:
            _cleanup_order(db, order_id)


def test_food_only_and_bar_only_with_discount_and_paid_status():
    with SessionLocal() as db:
        food_order_id = _create_test_order(
            db,
            [{"name": "Chicken Butter Masala", "qty": 2, "price": 300.0, "dept": "FOOD"}],
            paid=True,
            table_number="98",
        )
        bar_order_id = _create_test_order(
            db,
            [{"name": "Jagermeister (50ml)", "qty": 1, "price": 455.0, "dept": "BEVERAGE"}],
            paid=False,
            table_number="97",
        )

    try:
        with TestClient(app) as client:
            # Food-only, paid, 10% discount -> 600 - 60 = 540 taxable -> 13.5 CGST + 13.5 SGST = 567.00
            rf = client.post(
                "/api/v1/waiter/bills/generate-invoice",
                json={"order_id": food_order_id, "discount_pct": 10, "waiter_name": "Cashier"},
            )
            assert rf.status_code == 200
            f_inv = rf.json()
            assert f_inv["food_subtotal"] == 600.0
            assert f_inv["bar_subtotal"] == 0.0
            assert f_inv["discount_amount"] == 60.0
            assert f_inv["cgst"] == 13.5
            assert f_inv["sgst"] == 13.5
            assert f_inv["grand_total"] == 567.0
            assert f_inv["payment_status"] == "PAID"
            assert f_inv["amount_paid"] == 567.0
            assert f_inv["balance_due"] == 0.0

            # Bar-only, unpaid
            rb = client.post(
                "/api/v1/waiter/bills/generate-invoice",
                json={"order_id": bar_order_id, "discount_pct": 0, "waiter_name": "Cashier"},
            )
            assert rb.status_code == 200
            b_inv = rb.json()
            assert b_inv["food_subtotal"] == 0.0
            assert b_inv["bar_subtotal"] == 455.0
            assert b_inv["payment_status"] == "UNPAID"
    finally:
        with SessionLocal() as db:
            _cleanup_order(db, food_order_id)
            _cleanup_order(db, bar_order_id)
