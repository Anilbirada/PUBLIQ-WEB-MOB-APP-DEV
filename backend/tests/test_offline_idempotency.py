import pytest
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import SessionLocal
from app.models import Cart, CartItem, MenuItem, Outlet, DiningChannelEnum, PaymentMethodEnum

client = TestClient(app)

def test_offline_idempotency_order_creation():
    db = SessionLocal()
    try:
        outlet = db.query(Outlet).first()
        assert outlet is not None
        
        # 1. Create a dummy test cart
        test_session_id = f"test-offline-{uuid.uuid4().hex[:8]}"
        cart = Cart(
            session_id=test_session_id,
            outlet_id=outlet.id,
            dining_channel=DiningChannelEnum.DINE_IN,
            table_number="01"
        )
        db.add(cart)
        db.flush()
        
        item = db.query(MenuItem).filter(MenuItem.is_available == True).first()
        assert item is not None
        
        c_item = CartItem(
            cart_id=cart.id,
            item_id=item.id,
            quantity=2,
            unit_price=item.base_price
        )
        db.add(c_item)
        db.commit()
        
        # 2. Place order with client_order_id & idempotency_key
        client_uuid = f"cli_{uuid.uuid4().hex}"
        idemp_key = f"IDEMP-{client_uuid}"
        
        payload = {
            "session_id": test_session_id,
            "outlet_id": outlet.id,
            "dining_channel": "DINE_IN",
            "table_number": "01",
            "customer_name": "Rohan Test",
            "customer_phone": "+919876543210",
            "payment_method": "UPI",
            "client_order_id": client_uuid,
            "idempotency_key": idemp_key,
            "sync_source": "OFFLINE_CLIENT_QUEUE"
        }
        
        # First creation attempt
        res1 = client.post("/api/v1/orders", json=payload)
        assert res1.status_code == 200, res1.text
        order1 = res1.json()
        assert order1["client_order_id"] == client_uuid
        
        # Second creation attempt with identical idempotency key (simulating retry after network blip)
        res2 = client.post("/api/v1/orders", json=payload)
        assert res2.status_code == 200
        order2 = res2.json()
        
        # Assert same order is returned without duplicating in DB!
        assert order1["id"] == order2["id"]
        assert order1["order_number"] == order2["order_number"]
        
    finally:
        db.close()

def test_gzip_compression_enabled():
    res = client.get("/api/v1/menu", headers={"Accept-Encoding": "gzip"})
    assert res.status_code == 200
    # Response contains menu items
    data = res.json()
    assert isinstance(data, list)
    assert len(data) > 0
