import uuid
from sqlalchemy.orm import Session
from app.models import Restaurant, Outlet

def get_or_create_primary_outlet(db: Session) -> Outlet:
    """
    Safely retrieves or provisions the primary PUBLIQ HARAGADDE outlet
    and parent restaurant entity with guaranteed zero FK or schema errors.
    """
    outlet = db.query(Outlet).first()
    if outlet:
        return outlet

    rest = db.query(Restaurant).first()
    if not rest:
        rest = Restaurant(
            name="PUBLIQ",
            legal_name="PUBLIQ Hospitality & Entertainment Private Limited",
            gstin="29AABCP1234F1Z9",
            brand_tagline="The Art of Progressive Gastronomy & High-Energy Mixology",
            logo_url="/logo.svg"
        )
        db.add(rest)
        db.flush()

    outlet = Outlet(
        id=str(uuid.uuid4()),
        restaurant_id=rest.id,
        name="PUBLIQ HARAGADDE",
        code="PUB-HARAGADDE",
        address="QM73+544, Nosenuru Rd, Haragadde",
        city="Bengaluru",
        state="Karnataka",
        postal_code="560105",
        phone="+91 97417 44886",
        email="publiqbarresto@gmail.com",
        latitude=12.7628867,
        longitude=77.6528295,
        google_maps_url="https://maps.app.goo.gl/PirWhJBqftV9Md5v9?g_st=atm",
        is_active=True,
        alcohol_service_enabled=True,
        legal_drinking_age=21
    )
    db.add(outlet)
    db.commit()
    db.refresh(outlet)
    return outlet

def calculate_table_operational_status(table, active_order=None) -> dict:
    """
    Computes single-source-of-truth table status based on database state.
    7 Canonical Table Statuses:
    1. AVAILABLE (Green)
    2. OCCUPIED (Blue) - includes sub_stage: ORDER_PENDING, FOOD_PREPARING, DRINKS_PREPARING, ORDER_READY
    3. PAYMENT_PENDING (Orange)
    4. PAYMENT_COMPLETED (Purple)
    5. RELEASED (Light Grey - Released / Cleaned)
    6. RESERVED (Yellow)
    7. UNAVAILABLE (Red)
    """
    explicit_op = (getattr(table, "operational_status", None) or "").upper()

    if not active_order:
        if explicit_op in ["RESERVED", "UNAVAILABLE", "RELEASED", "CLEANED", "PAYMENT_COMPLETED"]:
            norm_status = "RELEASED" if explicit_op == "CLEANED" else explicit_op
            return {
                "status": norm_status,
                "occupancy_status": norm_status,
                "sub_stage": norm_status,
                "is_occupied": norm_status in ["PAYMENT_COMPLETED", "RESERVED"],
                "assigned_waiter": table.assigned_waiter_name,
                "assigned_waiter_id": table.assigned_waiter_id,
                "customer_name": None,
                "customer_phone": None,
                "active_order_id": None,
                "order_number": None,
                "order_status": None,
                "order_creation_time": None,
                "payment_status": None
            }

        if not table.is_occupied:
            return {
                "status": "AVAILABLE",
                "occupancy_status": "AVAILABLE",
                "sub_stage": "AVAILABLE",
                "is_occupied": False,
                "assigned_waiter": table.assigned_waiter_name,
                "assigned_waiter_id": table.assigned_waiter_id,
                "customer_name": None,
                "customer_phone": None,
                "active_order_id": None,
                "order_number": None,
                "order_status": None,
                "order_creation_time": None,
                "payment_status": None
            }

        return {
            "status": "OCCUPIED",
            "occupancy_status": "OCCUPIED",
            "sub_stage": "OCCUPIED",
            "is_occupied": True,
            "assigned_waiter": table.assigned_waiter_name,
            "assigned_waiter_id": table.assigned_waiter_id,
            "customer_name": None,
            "customer_phone": None,
            "active_order_id": None,
            "order_number": None,
            "order_status": None,
            "order_creation_time": None,
            "payment_status": None
        }

    # Active order exists on table
    o_status = active_order.order_status.value if hasattr(active_order.order_status, "value") else str(active_order.order_status)
    p_status = active_order.payment_status.value if hasattr(active_order.payment_status, "value") else str(active_order.payment_status)
    f_status = active_order.food_status or "NOT_ORDERED"
    b_status = active_order.beverage_status or "NOT_ORDERED"

    waiter_name = active_order.approved_by_waiter or active_order.waiter_name or table.assigned_waiter_name
    waiter_id = active_order.waiter_id or table.assigned_waiter_id

    sub_stage = "OCCUPIED"
    if p_status == "PAID":
        if explicit_op == "RELEASED":
            status_label = "RELEASED"
            sub_stage = "RELEASED"
        elif explicit_op == "PAYMENT_COMPLETED":
            status_label = "PAYMENT_COMPLETED"
            sub_stage = "PAYMENT_COMPLETED"
        else:
            status_label = "PAYMENT_COMPLETED"
            sub_stage = "PAYMENT_COMPLETED"
    elif explicit_op == "PAYMENT_PENDING":
        status_label = "PAYMENT_PENDING"
        sub_stage = "PAYMENT_PENDING"
    elif (
        o_status == "PLACED" or
        f_status == "PENDING_APPROVAL" or
        b_status == "PENDING_APPROVAL" or
        active_order.approved_by_waiter is None
    ):
        status_label = "OCCUPIED"
        sub_stage = "ORDER_PENDING"
    elif f_status in ["ACCEPTED", "PREPARING"]:
        status_label = "OCCUPIED"
        sub_stage = "FOOD_PREPARING"
    elif b_status in ["ACCEPTED", "PREPARING"]:
        status_label = "OCCUPIED"
        sub_stage = "DRINKS_PREPARING"
    elif f_status == "READY" or b_status == "READY" or o_status == "READY":
        status_label = "OCCUPIED"
        sub_stage = "ORDER_READY"
    elif f_status in ["SERVED", "REJECTED", "NOT_ORDERED"] and b_status in ["SERVED", "REJECTED", "NOT_ORDERED"]:
        status_label = "PAYMENT_PENDING"
        sub_stage = "PAYMENT_PENDING"
    else:
        status_label = "OCCUPIED"
        sub_stage = "OCCUPIED"

    is_table_occupied = status_label not in ["AVAILABLE", "RELEASED", "UNAVAILABLE"]

    return {
        "status": status_label,
        "occupancy_status": status_label,
        "sub_stage": sub_stage,
        "is_occupied": is_table_occupied,
        "assigned_waiter": waiter_name,
        "assigned_waiter_id": waiter_id,
        "customer_name": active_order.customer_name,
        "customer_phone": active_order.customer_phone,
        "active_order_id": active_order.id,
        "order_number": active_order.order_number,
        "order_status": o_status,
        "food_status": f_status,
        "beverage_status": b_status,
        "order_creation_time": active_order.created_at.isoformat() if active_order.created_at else None,
        "payment_status": p_status
    }
