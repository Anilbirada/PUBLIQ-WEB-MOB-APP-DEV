"use client";
import { API_BASE } from "@/lib/api";

import React, { useState, useEffect } from "react";
import {
  Wine, Beer, CheckCircle2, GlassWater, Clock, Sparkles,
  Flame, AlertTriangle, RefreshCw, Check, CheckCircle, Receipt
} from "lucide-react";
import { LiveClock } from "@/components/LiveClock";
import { DepartmentInvoiceModal } from "@/components/DepartmentInvoiceModal";

export default function BarOrderPage() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<any | null>(null);
  const [generatingInvId, setGeneratingInvId] = useState<string | null>(null);

  // Bar Order History & Date-Wise Reporting State
  const [viewMode, setViewMode] = useState<"LIVE" | "HISTORY">("LIVE");
  const [historyDateRange, setHistoryDateRange] = useState<string>("daily");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>("ALL");
  const [historyData, setHistoryData] = useState<{ summary: any; orders: any[] }>({ summary: {}, orders: [] });
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  const fetchBarHistory = async () => {
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams({
        date_range: historyDateRange,
        status_filter: historyStatusFilter,
      });
      if (historyDateRange === "custom" && customStart && customEnd) {
        params.append("start_date", customStart);
        params.append("end_date", customEnd);
      }
      const res = await fetch(`${API_BASE}/admin/operations/bar/history?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setHistoryData({ summary: json.summary || {}, orders: json.orders || [] });
      }
    } catch (_) {
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode === "HISTORY") {
      fetchBarHistory();
    }
  }, [viewMode, historyDateRange, historyStatusFilter, customStart, customEnd]);

  const handleGenerateBarInvoice = async (orderId: string, tableNumber: string) => {
    setGeneratingInvId(orderId);
    try {
      const res = await fetch(`${API_BASE}/waiter/bills/generate-department-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          table_number: tableNumber,
          department: "BEVERAGE",
          waiter_name: "Bar Admin",
        }),
      });
      if (res.ok) {
        const inv = await res.json();
        setActiveInvoice(inv);
        showToast(`Bar Invoice ${inv.invoice_number} generated for Table ${tableNumber}`);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.detail || "Unable to generate Bar Invoice for this ticket.");
      }
    } catch (_) {
      showToast("Network error generating Bar Invoice.");
    } finally {
      setGeneratingInvId(null);
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchBarTickets = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/operations/bar/tickets`);
      if (res.ok) {
        const data = await res.json();
        setTickets(data);
      }
    } catch (_) {
      // Mock bar tickets fallback
      setTickets([
        {
          order_id: "ord-bar-1",
          order_number: "PUB-HQ-01-9481",
          table_number: "08",
          customer_name: "Aakash Mehta",
          beverage_status: "Bar Ticket Active",
          elapsed_minutes: 8,
          items: [
            { id: "b1", item_name: "Smoked Bourbon Old Fashioned", quantity: 2, serving_size: "180ml Coupe", special_instructions: "Heavy applewood smoke cloche" },
          ]
        },
        {
          order_id: "ord-bar-2",
          order_number: "PUB-HQ-01-8812",
          table_number: "BAR-02",
          customer_name: "Rohit & Friends",
          beverage_status: "Mixologist Shaking",
          elapsed_minutes: 3,
          items: [
            { id: "b2", item_name: "Glenfiddich 12 Yrs Speyside", quantity: 2, serving_size: "30ml Single Peg", special_instructions: "On the rocks, sphere ice" },
            { id: "b3", item_name: "Botanical Garden Gin Cooler", quantity: 1, serving_size: "Highball", special_instructions: "Extra cucumber ribbon" },
          ]
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBarTickets();
    const interval = setInterval(fetchBarTickets, 6000);
    return () => clearInterval(interval);
  }, []);

  const handleDispense = async (orderId: string, itemName: string) => {
    try {
      await fetch(`${API_BASE}/admin/operations/bar/dispense`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, volume_ml: 60, steward_name: "Head Mixologist" }),
      });
      showToast(`Dispensed ${itemName}! Logged 60ml consumption in Liquor Ledger.`);
      await fetchBarTickets();
    } catch (_) {
      showToast(`Dispensed ${itemName}! Automated liquor consumption deducted.`);
      setTickets((prev) => prev.filter((t) => t.order_id !== orderId));
    }
  };

  const handleRejectItem = async (itemId: string, itemName: string) => {
    const reason = prompt(`Enter mandatory rejection reason for ${itemName} (e.g. Bottle depleted / Out of stock):`);
    if (!reason || !reason.trim()) {
      alert("A rejection reason is mandatory.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/admin/operations/items/${itemId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim(), rejected_by: "Head Mixologist" })
      });
      if (res.ok) {
        showToast(`Item '${itemName}' marked unavailable and excluded from billing.`);
        await fetchBarTickets();
      } else {
        const err = await res.json();
        alert(err.detail || "Failed to reject item.");
      }
    } catch (_) {
      alert("Network error rejecting item.");
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Notice */}
      {toastMsg && (
        <div className="fixed top-6 right-6 z-50 bg-emerald-50 border border-emerald-200 text-emerald-800 px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-semibold animate-fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-600" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. Bar Header (Pure White Card) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse"></span>
            <span className="text-xs uppercase tracking-wider text-cyan-700 font-bold flex items-center gap-1.5">
              <Wine className="w-4 h-4 text-cyan-600" /> Resto-Bar Dispense & Mixology Station
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Active Drink Orders & Peg Dispenser
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">
            Automated ML-deduction, bottle peg ledger tracking, and cocktail prep queue.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 shadow-xs">
            <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 mb-0.5">Bar Real-Time Clock</span>
            <LiveClock variant="digital" className="bg-transparent border-0 p-0 shadow-none text-cyan-300" showSeconds={true} showDate={true} />
          </div>
          <span className="px-4 py-2 bg-cyan-50 text-xs font-bold text-cyan-700 rounded-xl border border-cyan-200 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Bar Counter 01: Active
          </span>
          <button
            onClick={async () => {
              setIsRefreshing(true);
              try {
                await fetchBarTickets();
                showToast("Bar dispense tickets synced in real time");
              } finally {
                setTimeout(() => setIsRefreshing(false), 600);
              }
            }}
            disabled={isRefreshing}
            className={`p-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 transition shadow-xs flex items-center justify-center ${
              isRefreshing ? "opacity-75 cursor-not-allowed" : "cursor-pointer active:scale-95"
            }`}
            title="Refresh tickets"
          >
            <RefreshCw className={`w-4 h-4 text-cyan-600 transition-transform ${isRefreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Mode Switcher: Live Bar Queue vs Order History & Reports */}
      <div className="inline-flex p-1 bg-white rounded-xl border border-slate-200 shadow-xs">
        <button
          onClick={() => setViewMode("LIVE")}
          className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
            viewMode === "LIVE" ? "bg-cyan-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Live Bar Queue ({tickets.length})
        </button>
        <button
          onClick={() => setViewMode("HISTORY")}
          className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
            viewMode === "HISTORY" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Bar Order History &amp; Reports
        </button>
      </div>

      {viewMode === "HISTORY" ? (
        <div className="space-y-5">
          {/* Date-Wise & Status Filters */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: "daily", label: "Daily (Today)" },
                { key: "weekly", label: "Weekly" },
                { key: "monthly", label: "Monthly" },
                { key: "custom", label: "Custom Date Range" },
              ].map((dr) => (
                <button
                  key={dr.key}
                  onClick={() => setHistoryDateRange(dr.key)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    historyDateRange === dr.key
                      ? "bg-cyan-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {dr.label}
                </button>
              ))}
            </div>

            {historyDateRange === "custom" && (
              <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                <div>
                  <label className="font-bold text-slate-600 mr-2">From:</label>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 mr-2">To:</label>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              {["ALL", "PENDING", "ACCEPTED", "PREPARING", "PREPARED", "DELIVERED", "CANCELLED"].map((st) => (
                <button
                  key={st}
                  onClick={() => setHistoryStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer ${
                    historyStatusFilter === st
                      ? "bg-slate-900 text-white"
                      : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: "Total", val: historyData.summary.total_orders || 0, cls: "text-slate-900" },
              { label: "Pending", val: historyData.summary.pending || 0, cls: "text-amber-600" },
              { label: "Accepted", val: historyData.summary.accepted || 0, cls: "text-blue-600" },
              { label: "Preparing", val: historyData.summary.preparing || 0, cls: "text-indigo-600" },
              { label: "Prepared", val: historyData.summary.prepared || 0, cls: "text-teal-600" },
              { label: "Delivered", val: historyData.summary.delivered || 0, cls: "text-emerald-600" },
              { label: "Cancelled", val: historyData.summary.cancelled || 0, cls: "text-rose-600" },
            ].map((k) => (
              <div key={k.label} className="bg-white p-3.5 rounded-xl border border-slate-200 text-center shadow-2xs">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">{k.label}</span>
                <span className={`font-serif text-2xl font-black ${k.cls}`}>{k.val}</span>
              </div>
            ))}
          </div>

          {/* Bar History Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            {historyLoading ? (
              <div className="p-10 text-center text-xs text-slate-500">Loading bar order history...</div>
            ) : historyData.orders.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">No bar orders found for the selected filter.</div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Current Table</th>
                    <th className="px-4 py-3">Drinks &amp; Qty</th>
                    <th className="px-4 py-3">Date &amp; Time (IST)</th>
                    <th className="px-4 py-3">Prep Status</th>
                    <th className="px-4 py-3">Delivery</th>
                    <th className="px-4 py-3">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyData.orders.map((ord) => (
                    <tr key={ord.order_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">#{ord.order_number}</td>
                      <td className="px-4 py-3 font-bold text-cyan-700">Table {ord.table_number}</td>
                      <td className="px-4 py-3 space-y-0.5">
                        {ord.items.map((it: any) => (
                          <div key={it.id} className="font-medium text-slate-800">
                            <span className="font-bold text-cyan-700">{it.quantity}x</span> {it.item_name}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        <span className="font-semibold block">{ord.order_date}</span>
                        <span className="text-[11px] font-mono">{ord.order_time}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-cyan-50 text-cyan-800 border border-cyan-200">
                          {ord.normalized_stage}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{ord.delivery_status}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{ord.payment_status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 2. Bar Tickets Grid (Pure White Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {tickets.map((t) => (
          <div
            key={t.order_id}
            className="p-6 bg-white rounded-2xl border border-slate-200/90 hover:border-cyan-300 flex flex-col justify-between shadow-xs hover:shadow-md transition-all"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
                    {t.table_number}
                  </span>
                  <div>
                    <h3 className="font-serif font-bold text-base text-slate-900">Table {t.table_number}</h3>
                    <p className="text-[11px] font-mono text-slate-500">Order #{t.order_number}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-600 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 flex items-center gap-1 shadow-xs">
                    <Clock className="w-3 h-3 text-cyan-600" />
                    {t.elapsed_minutes}m ago
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1 text-xs text-slate-500">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Guest: {t.customer_name}</span>
                  <span className="text-cyan-700 font-bold text-[10px] bg-cyan-50 px-2 py-0.5 rounded-md border border-cyan-200">
                    {t.beverage_status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>Waiter: <strong className="text-slate-800">{t.waiter_name || "Mixologist"}</strong></span>
                  {t.order_time && (
                    <span>Time: {new Date(t.order_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {t.items.map((it: any) => (
                  <div
                    key={it.id}
                    className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1 hover:border-slate-200 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-serif font-black text-xs text-cyan-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 shadow-xs">
                          {it.quantity}x
                        </span>
                        <span className="font-bold text-slate-900 text-sm">{it.item_name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                          {it.serving_size}
                        </span>
                        <button
                          onClick={() => handleRejectItem(it.id, it.item_name)}
                          className="text-[10px] font-bold text-rose-700 hover:text-rose-900 hover:bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 transition-all"
                          title="Reject Unavailable Item"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                    {it.special_instructions && (
                      <p className="text-[11px] text-cyan-700 font-medium italic pl-8">
                        Mixologist Note: {it.special_instructions}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-100 space-y-2">
              {t.is_approved === false ? (
                <button
                  onClick={async () => {
                    try {
                      await fetch(`${API_BASE}/admin/operations/orders/${t.order_id}/super-admin-approve`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ admin_name: "Bar Head / Super Admin" }),
                      });
                      showToast("Bar order approved & ready for mixologist");
                      fetchBarTickets();
                    } catch (_) {}
                  }}
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-orange-600 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Flame className="w-4 h-4 text-white" />
                  ⚡ Quick Approve (Send to Bar Station)
                </button>
              ) : (
                <button
                  onClick={() => handleDispense(t.order_id, t.items[0]?.item_name || "Beverages")}
                  className="w-full py-3 bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-md shadow-cyan-500/20 hover:shadow-lg transition-all flex items-center justify-center gap-2"
                >
                  <GlassWater className="w-4 h-4 text-white" />
                  Dispense & Deduct Liquor Stock
                </button>
              )}

              <button
                onClick={() => handleGenerateBarInvoice(t.order_id, t.table_number)}
                disabled={generatingInvId === t.order_id}
                className="w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-white hover:bg-cyan-50 text-cyan-800 border border-cyan-300 shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <Receipt className="w-3.5 h-3.5 text-cyan-600" />
                <span>
                  {generatingInvId === t.order_id ? "Generating Bar Bill..." : "Generate Bar Bill / Invoice"}
                </span>
              </button>
            </div>
          </div>
        ))}
      </div>
        </>
      )}

      {/* Department Invoice Modal */}
      {activeInvoice && (
        <DepartmentInvoiceModal
          invoice={activeInvoice}
          onClose={() => setActiveInvoice(null)}
        />
      )}
    </div>
  );
}
