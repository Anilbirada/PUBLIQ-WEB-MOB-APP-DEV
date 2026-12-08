"""
PUBLIQ 3.0 Enterprise Database Models
Extends existing PUBLIQ models with full POS, KDS/Printer, Bar Automation,
Inventory Batch/FIFO/FEFO, Procurement GRN, Loyalty, Aggregators, WhatsApp,
Tally Accounting, Staff Leave/Shifts, and Multi-Outlet Transfer tables.
"""

import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime, Text, ForeignKey, JSON, UniqueConstraint
)
from app.core.database import Base


def gen_uuid() -> str:
    return str(uuid.uuid4())


# ---------------------------------------------------------------------------
# MODULE 1: ADVANCED POS & BILLING
# ---------------------------------------------------------------------------

class TaxConfiguration(Base):
    __tablename__ = "tax_configurations"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(100), nullable=False)
    tax_type = Column(String(30), default="GST")  # GST, VAT, SERVICE_CHARGE
    cgst_rate = Column(Float, default=2.5)
    sgst_rate = Column(Float, default=2.5)
    igst_rate = Column(Float, default=0.0)
    service_charge_rate = Column(Float, default=0.0)
    gstin = Column(String(30), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class CouponCode(Base):
    __tablename__ = "coupon_codes"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    code = Column(String(40), unique=True, nullable=False, index=True)
    description = Column(String(255), nullable=True)
    discount_type = Column(String(20), default="PERCENT")  # PERCENT, FLAT
    discount_value = Column(Float, nullable=False)
    min_order_amount = Column(Float, default=0.0)
    max_discount_amount = Column(Float, nullable=True)
    usage_limit = Column(Integer, default=1000)
    times_used = Column(Integer, default=0)
    valid_until = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class HeldBill(Base):
    __tablename__ = "held_bills"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    table_number = Column(String(20), nullable=True, index=True)
    customer_name = Column(String(120), nullable=True)
    customer_phone = Column(String(30), nullable=True)
    cashier_name = Column(String(120), nullable=False)
    items_json = Column(JSON, nullable=False)
    subtotal = Column(Float, default=0.0)
    notes = Column(Text, nullable=True)
    status = Column(String(20), default="HELD", index=True)  # HELD, RESUMED, CANCELLED
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    resumed_at = Column(DateTime, nullable=True)


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    bill_id = Column(String(36), ForeignKey("pos_bills.id", ondelete="SET NULL"), nullable=True)
    idempotency_key = Column(String(100), unique=True, nullable=False, index=True)
    payment_mode = Column(String(30), nullable=False)  # CASH, UPI, CARD, SPLIT
    amount = Column(Float, nullable=False)
    is_partial = Column(Boolean, default=False)
    reference_number = Column(String(100), nullable=True)
    collected_by = Column(String(120), nullable=True)
    status = Column(String(20), default="COMPLETED")  # COMPLETED, REFUNDED, REVERSED
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class BillRefund(Base):
    __tablename__ = "bill_refunds"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    bill_id = Column(String(36), ForeignKey("pos_bills.id", ondelete="SET NULL"), nullable=True)
    refund_amount = Column(Float, nullable=False)
    refund_mode = Column(String(30), default="UPI")
    reason = Column(Text, nullable=False)
    requested_by = Column(String(120), nullable=False)
    approved_by_manager = Column(String(120), nullable=False)
    status = Column(String(20), default="COMPLETED")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 2: KITCHEN STATIONS & PHYSICAL PRINTER ADAPTERS
# ---------------------------------------------------------------------------

class KitchenStation(Base):
    __tablename__ = "kitchen_stations"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    code = Column(String(40), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    department = Column(String(30), default="FOOD")  # FOOD, BEVERAGE
    sla_minutes = Column(Integer, default=15)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class PrinterDevice(Base):
    __tablename__ = "printer_devices"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(100), nullable=False)
    role = Column(String(40), nullable=False)  # KITCHEN, BAR, CASHIER
    station_code = Column(String(40), nullable=True)
    protocol = Column(String(30), default="NETWORK_ESCPOS")  # NETWORK_ESCPOS, BLUETOOTH, USB, OS_SPOOLER
    address = Column(String(120), nullable=True)  # IP:Port or MAC
    connection_status = Column(String(30), default="NOT_CONNECTED")  # CONNECTED, NOT_CONNECTED, ERROR
    last_heartbeat_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class PrintJobLog(Base):
    __tablename__ = "print_job_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    printer_id = Column(String(36), ForeignKey("printer_devices.id", ondelete="SET NULL"), nullable=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    job_type = Column(String(30), default="KOT")  # KOT, REPRINT_KOT, BAR_TICKET, RECEIPT
    idempotency_key = Column(String(100), unique=True, nullable=False, index=True)
    is_reprint = Column(Boolean, default=False)
    requested_by = Column(String(120), nullable=True)
    retry_count = Column(Integer, default=0)
    status = Column(String(30), default="QUEUED")  # QUEUED, PRINTED, FAILED_PRINTER_OFFLINE
    error_message = Column(Text, nullable=True)
    payload_preview = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 3: AUTOMATED BAR INVENTORY LEDGER
# ---------------------------------------------------------------------------

class BarPourEvent(Base):
    __tablename__ = "bar_pour_events"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    liquor_item_id = Column(String(36), ForeignKey("liquor_items.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    idempotency_key = Column(String(120), unique=True, nullable=False, index=True)
    event_type = Column(String(30), nullable=False)  # DISPENSE, BOTTLE_OPEN, BOTTLE_CLOSE, COMPLIMENTARY, BREAKAGE, WASTAGE, REVERSAL
    volume_ml = Column(Float, nullable=False)
    peg_size_ml = Column(Float, default=30.0)
    bartender_name = Column(String(120), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 4 & 5: INVENTORY BATCHES (FIFO/FEFO) & RECIPE AUTO-DEDUCTION
# ---------------------------------------------------------------------------

class InventoryBatch(Base):
    __tablename__ = "inventory_batches"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    raw_material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_number = Column(String(60), nullable=False, index=True)
    quantity_received = Column(Float, nullable=False)
    quantity_remaining = Column(Float, nullable=False)
    unit_cost = Column(Float, default=0.0)
    expiry_date = Column(DateTime, nullable=True, index=True)
    received_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)


class RecipeDeductionLog(Base):
    __tablename__ = "recipe_deduction_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    recipe_id = Column(String(36), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    idempotency_key = Column(String(120), unique=True, nullable=False, index=True)
    status = Column(String(20), default="DEDUCTED")  # DEDUCTED, REVERSED
    details_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 6: PROCUREMENT ERP (REQUISITIONS, GRN, VENDOR PAYMENTS)
# ---------------------------------------------------------------------------

class PurchaseRequisition(Base):
    __tablename__ = "purchase_requisitions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    requisition_number = Column(String(50), unique=True, nullable=False)
    requested_by = Column(String(120), nullable=False)
    approved_by = Column(String(120), nullable=True)
    items_json = Column(JSON, nullable=False)
    estimated_total = Column(Float, default=0.0)
    status = Column(String(30), default="PENDING_APPROVAL")  # PENDING_APPROVAL, APPROVED, REJECTED, CONVERTED_TO_PO
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class GoodsReceiptNote(Base):
    __tablename__ = "goods_receipt_notes"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    po_id = Column(String(36), ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    grn_number = Column(String(50), unique=True, nullable=False)
    received_by = Column(String(120), nullable=False)
    items_json = Column(JSON, nullable=False)
    invoice_number = Column(String(80), nullable=True)
    invoice_amount = Column(Float, default=0.0)
    is_partial = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class VendorPayment(Base):
    __tablename__ = "vendor_payments"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    supplier_id = Column(String(36), ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True)
    po_id = Column(String(36), ForeignKey("purchase_orders.id", ondelete="SET NULL"), nullable=True)
    amount = Column(Float, nullable=False)
    payment_mode = Column(String(30), default="BANK_TRANSFER")
    reference_number = Column(String(100), nullable=True)
    paid_by = Column(String(120), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 7: CRM & LOYALTY ENGINE
# ---------------------------------------------------------------------------

class LoyaltyRule(Base):
    __tablename__ = "loyalty_rules"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    spend_unit_rupees = Column(Float, default=100.0)
    points_per_unit = Column(Integer, default=5)
    rupees_per_point_redeem = Column(Float, default=1.0)
    min_redeem_points = Column(Integer, default=50)
    max_redeem_points = Column(Integer, default=2000)
    expiry_days = Column(Integer, default=365)
    is_active = Column(Boolean, default=True)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class LoyaltyLedger(Base):
    __tablename__ = "loyalty_ledger"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    customer_id = Column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    idempotency_key = Column(String(120), unique=True, nullable=False, index=True)
    transaction_type = Column(String(30), nullable=False)  # EARN, REDEEM, REVERSAL, ADJUSTMENT
    points = Column(Integer, nullable=False)  # positive or negative
    description = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 8: FOOD AGGREGATORS (ZOMATO / SWIGGY)
# ---------------------------------------------------------------------------

class AggregatorConnector(Base):
    __tablename__ = "aggregator_connectors"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    platform = Column(String(30), unique=True, nullable=False)  # ZOMATO, SWIGGY
    mode = Column(String(20), default="SANDBOX")  # SANDBOX, LIVE
    is_configured = Column(Boolean, default=False)
    webhook_secret_hash = Column(String(128), nullable=True)
    last_sync_at = Column(DateTime, nullable=True)
    status = Column(String(30), default="SANDBOX_READY")


class AggregatorOrder(Base):
    __tablename__ = "aggregator_orders"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    platform = Column(String(30), nullable=False, index=True)  # ZOMATO, SWIGGY
    external_order_id = Column(String(100), nullable=False, index=True)
    local_order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    customer_name = Column(String(120), nullable=True)
    total_amount = Column(Float, default=0.0)
    status = Column(String(30), default="RECEIVED")
    raw_payload = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    __table_args__ = (UniqueConstraint("platform", "external_order_id", name="uq_aggregator_platform_order"),)


class IntegrationLog(Base):
    __tablename__ = "integration_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    integration_name = Column(String(40), nullable=False, index=True)  # ZOMATO, SWIGGY, WHATSAPP, TALLY
    direction = Column(String(20), default="INBOUND")  # INBOUND, OUTBOUND
    status = Column(String(20), default="SUCCESS")  # SUCCESS, FAILED, REJECTED
    message = Column(Text, nullable=True)
    payload_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 9: WHATSAPP BUSINESS INTEGRATION
# ---------------------------------------------------------------------------

class WhatsAppTemplate(Base):
    __tablename__ = "whatsapp_templates"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(80), unique=True, nullable=False)
    category = Column(String(40), nullable=False)  # INVOICE, ORDER_STATUS, RESERVATION, LOYALTY, PROMO
    body_text = Column(Text, nullable=False)
    is_approved = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class WhatsAppConsent(Base):
    __tablename__ = "whatsapp_consents"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    phone = Column(String(30), unique=True, nullable=False, index=True)
    transactional_opt_in = Column(Boolean, default=True)
    promotional_opt_in = Column(Boolean, default=False)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class WhatsAppMessageLog(Base):
    __tablename__ = "whatsapp_message_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    phone = Column(String(30), nullable=False, index=True)
    template_name = Column(String(80), nullable=False)
    category = Column(String(40), nullable=False)
    rendered_body = Column(Text, nullable=False)
    provider_mode = Column(String(20), default="SANDBOX")
    status = Column(String(30), default="QUEUED_SANDBOX")  # QUEUED_SANDBOX, SENT, BLOCKED_OPT_OUT, FAILED
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 10: TALLY ACCOUNTING INTEGRATION
# ---------------------------------------------------------------------------

class TallyExportBatch(Base):
    __tablename__ = "tally_export_batches"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    voucher_type = Column(String(40), nullable=False)  # SALES, PURCHASE, EXPENSE, TAX_SUMMARY, LEDGER
    period_start = Column(String(20), nullable=False)
    period_end = Column(String(20), nullable=False)
    export_hash = Column(String(128), unique=True, nullable=False, index=True)
    record_count = Column(Integer, default=0)
    total_amount = Column(Float, default=0.0)
    status = Column(String(30), default="EXPORTED_OFFLINE")  # EXPORTED_OFFLINE, SYNCED_TALLY, FAILED
    created_by = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 11: STAFF LEAVE & SHIFTS
# ---------------------------------------------------------------------------

class StaffLeaveRequest(Base):
    __tablename__ = "staff_leave_requests"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    employee_id = Column(String(36), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    leave_type = Column(String(30), default="CASUAL")  # CASUAL, SICK, EARNED
    start_date = Column(String(20), nullable=False)
    end_date = Column(String(20), nullable=False)
    reason = Column(Text, nullable=True)
    status = Column(String(20), default="PENDING")  # PENDING, APPROVED, REJECTED
    approved_by = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class StaffShiftAssignment(Base):
    __tablename__ = "staff_shift_assignments"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=True, index=True)
    employee_id = Column(String(36), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    shift_name = Column(String(40), nullable=False)  # MORNING, EVENING, NIGHT
    shift_date = Column(String(20), nullable=False)
    start_time = Column(String(10), default="10:00")
    end_time = Column(String(10), default="19:00")
    overtime_hours = Column(Float, default=0.0)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 13: INTER-OUTLET STOCK TRANSFERS
# ---------------------------------------------------------------------------

class InterOutletTransfer(Base):
    __tablename__ = "inter_outlet_transfers"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    from_outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=False, index=True)
    to_outlet_id = Column(String(36), ForeignKey("outlets.id", ondelete="CASCADE"), nullable=False, index=True)
    raw_material_id = Column(String(36), ForeignKey("raw_materials.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Float, nullable=False)
    transferred_by = Column(String(120), nullable=False)
    status = Column(String(20), default="COMPLETED")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


# ---------------------------------------------------------------------------
# MODULE 16: MULTI-TENANT COMMERCIAL SAAS & PLATFORM ADMIN
# ---------------------------------------------------------------------------

class TenantSettings(Base):
    __tablename__ = "tenant_settings"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    restaurant_id = Column(String(36), ForeignKey("restaurants.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    restaurant_name = Column(String(150), nullable=False)
    owner_name = Column(String(120), nullable=False)
    logo_url = Column(String(500), nullable=True)
    address = Column(Text, nullable=True)
    upi_id = Column(String(120), nullable=True)
    gstin = Column(String(30), nullable=True)
    cgst_rate = Column(Float, default=2.5)
    sgst_rate = Column(Float, default=2.5)
    service_charge_rate = Column(Float, default=0.0)
    currency = Column(String(10), default="INR")
    timezone_name = Column(String(60), default="Asia/Kolkata")
    invoice_prefix = Column(String(20), default="INV")
    invoice_footer = Column(String(255), default="Thank you for dining with us!")
    is_active = Column(Boolean, default=True)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class SubscriptionRecord(Base):
    __tablename__ = "subscription_records"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    restaurant_id = Column(String(36), ForeignKey("restaurants.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    plan_name = Column(String(40), default="PRO_HOSPITALITY")  # STARTER, PRO_HOSPITALITY, ENTERPRISE
    status = Column(String(20), default="ACTIVE", index=True)  # TRIAL, ACTIVE, SUSPENDED
    max_outlets = Column(Integer, default=3)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class SupportAccessAudit(Base):
    __tablename__ = "support_access_audits"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    platform_admin_id = Column(String(60), nullable=False)
    platform_admin_name = Column(String(120), nullable=False)
    target_restaurant_id = Column(String(36), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    reason = Column(Text, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
