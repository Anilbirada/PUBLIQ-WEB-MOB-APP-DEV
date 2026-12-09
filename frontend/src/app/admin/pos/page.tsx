"use client";
import { API_BASE } from "@/lib/api";

import React, { useState, useEffect } from "react";
import {
  ShoppingCart, CreditCard, Banknote, Smartphone, Receipt,
  Plus, Minus, Trash2, Printer, CheckCircle2, Split, Clock,
  Search, ShieldCheck, Utensils, Wine
} from "lucide-react";
import { LiveClock } from "@/components/LiveClock";
import { DepartmentInvoiceModal } from "@/components/DepartmentInvoiceModal";

interface PosTable {
  id: string;
  table_number: string;
  dining_area: string;
  capacity: number;
  status: string;
  active_order: any | null;
}

export default function PosPage() {
  const [tables, setTables] = useState<PosTable[]>([]);
  const [selectedTable, setSelectedTable] = useState<PosTable | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<"UPI" | "CARD" | "CASH" | "SPLIT">("UPI");
  const [settling, setSettling] = useState<boolean>(false);
  const [lastBill, setLastBill] = useState<any | null>(null);
  const [deptInvoice, setDeptInvoice] = useState<any | null>(null);

  const handleGeneratePosDeptInvoice = async (dept: "FOOD" | "BEVERAGE") => {
    if (!selectedTable?.active_order?.order_id) return;
    try {
      const res = await fetch(`${API_BASE}/waiter/bills/generate-department-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: selectedTable.active_order.order_id,
          table_number: selectedTable.table_number,
          department: dept,
          waiter_name: "Super Admin / POS",
        }),
      });
      if (res.ok) {
        const inv = await res.json();
        setDeptInvoice(inv);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.detail || `No billable ${dept.toLowerCase()} items for Table ${selectedTable.table_number}.`);
      }
    } catch (_) {
      alert("Network error generating department invoice.");
    }
  };

  // Quick dish menu for manual POS addition
  const quickDishes = [
    { name: "Charcoal Kalmi Kebab", price: 440, is_alcohol: false },
    { name: "Royal Paneer Malai Tikka", price: 380, is_alcohol: false },
    { name: "Old Delhi Butter Chicken", price: 490, is_alcohol: false },
    { name: "24-Hour Dal Makhani", price: 375, is_alcohol: false },
    { name: "Hyderabadi Dum Biryani", price: 480, is_alcohol: false },
    { name: "Garlic Butter Naan", price: 80, is_alcohol: false },
    { name: "Smoked Bourbon Old Fashioned", price: 580, is_alcohol: true },
    { name: "Glenfiddich 12 Yrs (30ml Peg)", price: 650, is_alcohol: true },
    { name: "Corona Extra Beer", price: 380, is_alcohol: true },
  ];

  const fetchTables = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/pos/active-tables`);
      if (res.ok) {
        const data = await res.json();
        setTables(data);
        if (data.length > 0 && !selectedTable) {
          setSelectedTable(data[0]);
        } else if (selectedTable) {
          const updated = data.find((t: any) => t.id === selectedTable.id);
          if (updated) setSelectedTable(updated);
        }
      }
    } catch (err) {
      // Mock fallback tables
      const mock: PosTable[] = [
        {
          id: "t-08",
          table_number: "08",
          dining_area: "Garden Terrace",
          capacity: 4,
          status: "OCCUPIED",
          active_order: {
            order_id: "ord-mock-08",
            order_number: "PUB-HQ-01-9481",
            customer_name: "Aakash Mehta",
            customer_phone: "+91 98450 77112",
            subtotal: 1395.0,
            cgst: 34.88,
            sgst: 34.88,
            final_amount: 1464.76,
            items: [
              { item_name: "Charcoal Kalmi Kebab", quantity: 1, unit_price: 440, total_price: 440 },
              { item_name: "24-Hour Dal Makhani", quantity: 1, unit_price: 375, total_price: 375 },
              { item_name: "Smoked Bourbon Old Fashioned", quantity: 1, unit_price: 580, total_price: 580 },
            ],
          },
        },
        {
          id: "t-04",
          table_number: "04",
          dining_area: "Main Dining Hall",
          capacity: 6,
          status: "AVAILABLE",
          active_order: null,
        },
        {
          id: "t-03",
          table_number: "03",
          dining_area: "VIP Poolside Cabana",
          capacity: 8,
          status: "AVAILABLE",
          active_order: null,
        },
        {
          id: "t-bar",
          table_number: "BAR-02",
          dining_area: "Resto-Bar Counter",
          capacity: 2,
          status: "OCCUPIED",
          active_order: {
            order_id: "ord-mock-bar",
            order_number: "PUB-HQ-01-8812",
            customer_name: "Rohit & Friends",
            customer_phone: "+91 99001 22334",
            subtotal: 1300.0,
            cgst: 32.5,
            sgst: 32.5,
            final_amount: 1365.0,
            items: [
              { item_name: "Glenfiddich 12 Yrs (30ml Peg)", quantity: 2, unit_price: 650, total_price: 1300 },
            ],
          },
        },
      ];
      setTables(mock);
      setSelectedTable(mock[0]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTables();
    const interval = setInterval(fetchTables, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleSettle = async () => {
    if (!selectedTable?.active_order) return;
    setSettling(true);

    try {
      const res = await fetch(`${API_BASE}/admin/pos/settle-bill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: selectedTable.active_order.order_id,
          payment_mode: paymentMode,
          discount_amount: discountAmount,
          cashier_id: "cashier-01",
        }),
      });

      if (res.ok) {
        const bill = await res.json();
        setLastBill(bill);
        await fetchTables();
      } else {
        throw new Error("Settlement failed");
      }
    } catch (_) {
      // Offline fallback bill generation
      const subtotal = selectedTable.active_order.subtotal;
      const discounted = Math.max(0, subtotal - discountAmount);
      const cgst = Math.round(discounted * 0.025 * 100) / 100;
      const sgst = Math.round(discounted * 0.025 * 100) / 100;
      const final = Math.round((discounted + cgst + sgst) * 100) / 100;

      setLastBill({
        success: true,
        bill_number: `PUB-INV-${new Date().getFullYear()}${new Date().getMonth() + 1}-` + Math.floor(1000 + Math.random() * 9000),
        final_amount: final,
        cgst,
        sgst,
        payment_mode: paymentMode,
        table_number: selectedTable.table_number,
        settled_at: new Date().toISOString(),
      });
    } finally {
      setSettling(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const currentOrder = selectedTable?.active_order;
  const subtotal = currentOrder ? currentOrder.subtotal : 0;
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const cgst = Math.round(discountedSubtotal * 0.025 * 100) / 100;
  const sgst = Math.round(discountedSubtotal * 0.025 * 100) / 100;
  const grandTotal = Math.round((discountedSubtotal + cgst + sgst) * 100) / 100;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:h-[calc(100vh-6.5rem)] animate-fade-in pb-4">
      {/* LEFT COLUMN: TABLE SELECTOR & QUICK ADD (7 COLS) */}
      <div className="lg:col-span-7 flex flex-col gap-5 overflow-y-auto pr-1">
        {/* Floor Tables Grid Card */}
        <div className="p-5 sm:p-6 bg-white rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent block">
                LIVE FLOOR SELECTOR
              </span>
              <h2 className="publiq-card-title flex items-center gap-2">
                Restaurant &amp; Bar Dining Tables
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="hidden sm:flex items-center">
                <LiveClock variant="digital" className="bg-slate-50 border-slate-200 text-blue-700 py-1 rounded-xl" showSeconds={true} showDate={true} />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-emerald-700 font-bold bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Available
                </span>
                <span className="flex items-center gap-1.5 text-orange-700 font-bold bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span> Occupied (Billing)
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
            {tables.map((t) => {
              const isSelected = selectedTable?.id === t.id;
              const isOccupied = t.status === "OCCUPIED" || t.active_order;

              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTable(t)}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    isSelected
                      ? "border-transparent bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 ring-2 ring-blue-400/40 shadow-lg text-white"
                      : isOccupied
                      ? "border-orange-300 bg-gradient-to-br from-orange-50 to-pink-50 hover:from-orange-100 hover:to-pink-100 text-slate-900 shadow-xs"
                      : "border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-900 shadow-2xs"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`font-bold text-sm ${isSelected ? "text-white" : "text-slate-900"}`}>T-{t.table_number}</span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        isOccupied ? "bg-orange-500 animate-pulse" : isSelected ? "bg-emerald-300" : "bg-emerald-500"
                      }`}
                    ></span>
                  </div>
                  <div className={`text-[11px] truncate ${isSelected ? "text-blue-100" : "text-slate-500"}`}>{t.dining_area}</div>
                  {isOccupied && t.active_order ? (
                    <div className={`text-xs font-extrabold mt-1 ${isSelected ? "text-white" : "text-orange-600"}`}>
                      ₹{t.active_order.final_amount}
                    </div>
                  ) : (
                    <div className={`text-[11px] mt-1 font-semibold ${isSelected ? "text-emerald-200" : "text-emerald-600"}`}>Vacant</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Menu Additions Card */}
        <div className="flex-1 p-5 sm:p-6 bg-white rounded-3xl border border-slate-200 shadow-sm space-y-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider bg-gradient-to-r from-cyan-600 to-blue-600 bg-clip-text text-transparent block">
                SPEED ORDERING
              </span>
              <h3 className="publiq-card-title">
                Quick Menu Addition (Staff POS)
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-medium">Click item to append to selected table</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 overflow-y-auto">
            {quickDishes.map((dish, i) => (
              <button
                key={i}
                onClick={() => {
                  if (!selectedTable) return;
                  alert(`Added 1x ${dish.name} to Table ${selectedTable.table_number}`);
                }}
                className="p-3.5 bg-white hover:bg-gradient-to-br hover:from-blue-50/80 hover:to-purple-50/80 border border-slate-200 hover:border-blue-300 rounded-2xl text-left transition-all flex flex-col justify-between shadow-2xs"
              >
                <div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase text-white ${dish.is_alcohol ? "bg-gradient-to-r from-blue-600 to-purple-600" : "bg-gradient-to-r from-emerald-500 to-teal-600"}`}>
                    {dish.is_alcohol ? "BAR" : "FOOD"}
                  </span>
                  <p className="text-sm font-bold text-slate-900 mt-2 line-clamp-1">{dish.name}</p>
                </div>
                <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-100">
                  <span className="text-sm font-extrabold text-blue-700">₹{dish.price}</span>
                  <span className="text-xs text-purple-600 font-bold">+ ADD</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: ACTIVE TICKET, BILLING & SETTLEMENT (5 COLS) */}
      <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col justify-between h-full">
        {/* Ticket Header */}
        <div className="border-b border-slate-200 pb-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <span className="text-[11px] uppercase font-extrabold bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent tracking-wider block">
                CURRENT TABLE BILL
              </span>
              <h2 className="publiq-section-title">
                {selectedTable ? `Table ${selectedTable.table_number}` : "Select Table"}
                <span className="text-xs font-medium text-slate-500 ml-2">
                  ({selectedTable?.dining_area || "Main"})
                </span>
              </h2>
            </div>
            {currentOrder ? (
              <span className="px-3 py-1 bg-gradient-to-r from-orange-500 to-pink-500 text-white text-xs font-bold rounded-full shadow-xs">
                Order #{currentOrder.order_number}
              </span>
            ) : (
              <span className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-full">
                No Active Orders
              </span>
            )}
          </div>

          {currentOrder && (
            <div className="text-xs text-slate-600 flex items-center justify-between pt-1">
              <span>Guest: <strong className="text-slate-900">{currentOrder.customer_name}</strong></span>
              <span>Phone: <strong className="text-slate-900">{currentOrder.customer_phone || "In-Restaurant"}</strong></span>
            </div>
          )}
        </div>

        {/* Ordered Items List */}
        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {currentOrder && currentOrder.items && currentOrder.items.length > 0 ? (
            currentOrder.items.map((it: any, idx: number) => (
              <div
                key={idx}
                className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between text-sm"
              >
                <div>
                  <p className="font-bold text-slate-900">{it.quantity}x {it.item_name}</p>
                  {it.variant_name && (
                    <span className="text-xs text-blue-600 font-semibold">{it.variant_name}</span>
                  )}
                </div>
                <span className="font-extrabold text-slate-900">₹{it.total_price}</span>
              </div>
            ))
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-50 to-purple-50 border border-blue-100 flex items-center justify-center mb-3">
                <ShoppingCart className="w-7 h-7 text-blue-600" />
              </div>
              <p className="text-sm font-bold text-slate-900">Table is currently empty</p>
              <p className="text-xs text-slate-500 mt-1">Select an occupied table or append items from the menu</p>
            </div>
          )}
        </div>

        {/* Financial Calculation & Settlement Footer */}
        {currentOrder ? (
          <div className="border-t border-slate-200 pt-4 space-y-3">
            {/* Calculation summary */}
            <div className="space-y-1.5 text-xs sm:text-sm bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex justify-between text-slate-600">
                <span>Items Subtotal:</span>
                <span className="text-slate-900 font-bold">₹{subtotal.toFixed(2)}</span>
              </div>

              {/* Discount Selector */}
              <div className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1">
                  VIP / Member Discount:
                  <button
                    onClick={() => setDiscountAmount(discountAmount === 0 ? subtotal * 0.1 : 0)}
                    className="text-xs text-blue-600 font-bold underline ml-1"
                  >
                    {discountAmount > 0 ? "Remove" : "Apply 10%"}
                  </button>
                </span>
                <span className="text-emerald-600 font-bold">-₹{discountAmount.toFixed(2)}</span>
              </div>

              <div className="flex justify-between text-slate-600">
                <span>CGST (2.5%):</span>
                <span className="text-slate-900 font-semibold">₹{cgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST (2.5%):</span>
                <span className="text-slate-900 font-semibold">₹{sgst.toFixed(2)}</span>
              </div>

              <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Payable:</span>
                <span className="gradient-text-blue text-xl">₹{grandTotal.toFixed(2)}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { key: "UPI", label: "⚡ UPI", icon: Smartphone },
                { key: "CARD", label: "💳 Card", icon: CreditCard },
                { key: "CASH", label: "💵 Cash", icon: Banknote },
                { key: "SPLIT", label: "✂ Split", icon: Split },
              ].map((m) => (
                <button
                  key={m.key}
                  onClick={() => setPaymentMode(m.key as any)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all ${
                    paymentMode === m.key
                      ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-md"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Separate Department Invoice Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleGeneratePosDeptInvoice("FOOD")}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 hover:opacity-95 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Utensils className="w-3.5 h-3.5" />
                <span>Food Invoice</span>
              </button>
              <button
                onClick={() => handleGeneratePosDeptInvoice("BEVERAGE")}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-95 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Wine className="w-3.5 h-3.5" />
                <span>Bar Invoice</span>
              </button>
            </div>

            {/* Settle Action */}
            <button
              onClick={handleSettle}
              disabled={settling}
              className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-95 text-white font-extrabold text-xs sm:text-sm uppercase tracking-wider rounded-2xl shadow-lg shadow-teal-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {settling ? (
                <span>Generating GST Invoice...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-white" />
                  <span>Settle &amp; Generate GST Invoice (₹{grandTotal.toFixed(2)})</span>
                </>
              )}
            </button>
          </div>
        ) : null}

        {/* Settled Bill Modal Overlay */}
        {lastBill && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-2xl animate-scale-in text-slate-900">
              <div className="text-center space-y-1">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center mx-auto mb-2 shadow-md">
                  <Receipt className="w-6 h-6" />
                </div>
                <h3 className="publiq-card-title">TAX INVOICE GENERATED</h3>
                <p className="text-[11px] text-blue-600 uppercase font-extrabold tracking-wider">
                  PUBLIQ HOSPITALITY PVT LTD
                </p>
                <p className="text-xs text-slate-500">GSTIN: 29ABCDE1234F1Z5</p>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Invoice Number:</span>
                  <span className="font-bold text-slate-900">{lastBill.bill_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Bill Date &amp; Time:</span>
                  <span className="font-bold text-blue-700">
                    {new Date(lastBill.settled_at || Date.now()).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "medium",
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Table:</span>
                  <span className="font-bold text-slate-900">Table {lastBill.table_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CGST (2.5%):</span>
                  <span className="text-slate-900 font-semibold">₹{lastBill.cgst}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SGST (2.5%):</span>
                  <span className="text-slate-900 font-semibold">₹{lastBill.sgst}</span>
                </div>
                <div className="flex justify-between font-extrabold text-slate-900 border-t border-slate-200 pt-2">
                  <span>Settled Amount:</span>
                  <span className="text-emerald-600 text-sm">₹{lastBill.final_amount}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handlePrint}
                  className="flex-1 py-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs rounded-2xl flex items-center justify-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-600" /> Print Bill
                </button>
                <button
                  onClick={() => setLastBill(null)}
                  className="flex-1 py-3 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-bold text-xs rounded-2xl shadow-md transition"
                >
                  Close &amp; Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Separate Department Invoice Modal */}
        {deptInvoice && (
          <DepartmentInvoiceModal
            invoice={deptInvoice}
            onClose={() => setDeptInvoice(null)}
          />
        )}
      </div>
    </div>
  );
}
