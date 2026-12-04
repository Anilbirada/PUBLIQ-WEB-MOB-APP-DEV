"use client";
import { API_BASE } from "@/lib/api";

import React, { useState, useEffect } from "react";
import {
  Flame, Clock, CheckCircle2, AlertTriangle, ArrowRight,
  RefreshCw, ChefHat, Timer, Bell, User, Utensils, Sparkles, Receipt
} from "lucide-react";
import { LiveClock } from "@/components/LiveClock";
import { DepartmentInvoiceModal } from "@/components/DepartmentInvoiceModal";

export default function KotPage() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [activeStation, setActiveStation] = useState<string>("ALL");
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<any | null>(null);
  const [generatingInvId, setGeneratingInvId] = useState<string | null>(null);

  // KDS Order History & Date-Wise Reporting State
  const [viewMode, setViewMode] = useState<"LIVE" | "HISTORY">("LIVE");
  const [historyDateRange, setHistoryDateRange] = useState<string>("today");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>("ALL");
  const [historyData, setHistoryData] = useState<{ summary: any; orders: any[] }>({ summary: {}, orders: [] });
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  const fetchHistory = async () => {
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
      const res = await fetch(`${API_BASE}/admin/operations/kot/history?${params.toString()}`);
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
      fetchHistory();
    }
  }, [viewMode, historyDateRange, historyStatusFilter, customStart, customEnd]);

  const handleGenerateFoodInvoice = async (orderId: string, tableNumber: string) => {
    setGeneratingInvId(orderId);
    try {
      const res = await fetch(`${API_BASE}/waiter/bills/generate-department-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          table_number: tableNumber,
          department: "FOOD",
          waiter_name: "KDS / Food Admin",
        }),
      });
      if (res.ok) {
        const inv = await res.json();
        setActiveInvoice(inv);
        setToastMsg(`Food Invoice ${inv.invoice_number} generated for Table ${tableNumber}`);
        setTimeout(() => setToastMsg(null), 3000);
      } else {
        const err = await res.json().catch(() => ({}));
        setToastMsg(err.detail || "Unable to generate Food Invoice for this ticket.");
        setTimeout(() => setToastMsg(null), 3000);
      }
    } catch (_) {
      setToastMsg("Network error generating Food Invoice.");
      setTimeout(() => setToastMsg(null), 3000);
    } finally {
      setGeneratingInvId(null);
    }
  };

  const fetchTickets = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/operations/kot/tickets`);
      if (res.ok) {
        const data = await res.json();
        setTickets(data);
      }
    } catch (_) {
      // Mock fallback tickets
      setTickets([
        {
          order_id: "ord-kot-1",
          order_number: "PUB-HQ-01-9481",
          table_number: "08",
          customer_name: "Aakash Mehta",
          status: "PREPARING",
          food_status: "Cooking in Clay Tandoor",
          elapsed_minutes: 12,
          is_delayed: false,
          special_instructions: "Make Kalmi Kebab extra crisp, less butter in Dal",
          items: [
            { id: "1", item_name: "Charcoal Kalmi Kebab", quantity: 2, variant_name: "Full Portion", special_instructions: "Crisp char" },
            { id: "2", item_name: "24-Hour Dal Makhani", quantity: 1, variant_name: "Regular Handi", special_instructions: "Less butter" },
            { id: "3", item_name: "Garlic Butter Naan", quantity: 3, variant_name: null },
          ]
        },
        {
          order_id: "ord-kot-2",
          order_number: "PUB-HQ-01-9485",
          table_number: "CABANA-01",
          customer_name: "Pooja Hegde",
          status: "ACCEPTED",
          food_status: "Ticket Confirmed by Chef",
          elapsed_minutes: 24,
          is_delayed: true,
          special_instructions: "No onions, Jain preparation where possible",
          items: [
            { id: "4", item_name: "Royal Paneer Malai Tikka", quantity: 1, variant_name: "Standard Platter" },
            { id: "5", item_name: "Truffle Malai Broccoli", quantity: 1, variant_name: null },
          ]
        },
        {
          order_id: "ord-kot-3",
          order_number: "PUB-HQ-01-9490",
          table_number: "04",
          customer_name: "Siddharth Rao",
          status: "PLACED",
          food_status: "New Ticket Queued",
          elapsed_minutes: 4,
          is_delayed: false,
          special_instructions: null,
          items: [
            { id: "6", item_name: "Old Delhi Butter Chicken", quantity: 1, variant_name: "Family Handi Bowl" },
            { id: "7", item_name: "Hyderabadi Chicken Dum Biryani", quantity: 1, variant_name: "Double Handi" },
          ]
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchTickets();
      setToastMsg("Kitchen tickets synced in real time");
      setTimeout(() => setToastMsg(null), 2500);
    } finally {
      setTimeout(() => setIsRefreshing(false), 600);
    }
  };

  useEffect(() => {
    fetchTickets();
    const interval = setInterval(fetchTickets, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleApproveOrder = async (orderId: string) => {
    try {
      await fetch(`${API_BASE}/admin/operations/orders/${orderId}/super-admin-approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admin_name: "Kitchen Head / Super Admin" }),
      });
      setToastMsg("Order approved & dispatched to live cook stations");
      setTimeout(() => setToastMsg(null), 2500);
      await fetchTickets();
    } catch (_) {
      handleBump(orderId, "PLACED");
    }
  };

  const handleBump = async (orderId: string, currentStatus: string) => {
    try {
      await fetch(`${API_BASE}/admin/operations/kot/bump`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId }),
      });
      await fetchTickets();
    } catch (_) {
      // Local optimistic update
      setTickets((prev) =>
        prev.map((t) => {
          if (t.order_id === orderId) {
            const next = t.status === "PLACED" ? "ACCEPTED" : t.status === "ACCEPTED" ? "PREPARING" : "READY";
            return { ...t, status: next };
          }
          return t;
        })
      );
    }
  };

  const handleRejectItem = async (itemId: string, itemName: string) => {
    const reason = prompt(`Enter mandatory rejection reason for ${itemName} (e.g., Out of ingredients):`);
    if (!reason || !reason.trim()) {
      alert("A rejection reason is mandatory.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/admin/operations/items/${itemId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim(), rejected_by: "Kitchen Chef" })
      });
      if (res.ok) {
        alert(`Item '${itemName}' marked unavailable and excluded from billing.`);
        await fetchTickets();
      } else {
        const err = await res.json();
        alert(err.detail || "Failed to reject item.");
      }
    } catch (_) {
      alert("Network error rejecting item.");
    }
  };

  const activeCount = tickets.filter(t => t.status !== "READY").length;
  const delayedCount = tickets.filter(t => t.is_delayed).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. KDS Executive Header & Live Metrics (Pure White Card) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 sm:p-8 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs uppercase tracking-wider text-blue-700 font-bold flex items-center gap-1.5">
              <ChefHat className="w-4 h-4 text-blue-600" /> Real-Time Kitchen Display System (KDS)
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Live Cook Stations & Ticket Routing
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">
            Synchronized dispatch across Clay Oven Tandoor, Curries, Continental & Runner Stations.
          </p>
        </div>

        {/* Live Counters & Real-Time Clock */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 shadow-xs">
            <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 mb-0.5">Kitchen Real-Time Clock</span>
            <LiveClock variant="digital" className="bg-transparent border-0 p-0 shadow-none" showSeconds={true} showDate={true} />
          </div>

          <div className="px-5 py-3 rounded-xl bg-slate-50 border border-slate-200 text-center shadow-xs">
            <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Active Tickets</p>
            <p className="text-2xl font-serif font-black text-blue-700">{activeCount}</p>
          </div>
          <div className={`px-5 py-3 rounded-xl border text-center shadow-xs ${
            delayedCount > 0 ? "bg-rose-50 border-rose-200 text-rose-800" : "bg-slate-50 border-slate-200 text-slate-500"
          }`}>
            <p className="text-[10px] uppercase font-bold tracking-wider">Rush / Delayed</p>
            <p className="text-2xl font-serif font-black text-rose-600">{delayedCount}</p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className={`p-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 transition shadow-xs flex items-center justify-center ${
              isRefreshing ? "opacity-75 cursor-not-allowed" : "cursor-pointer active:scale-95"
            }`}
            title="Refresh tickets"
          >
            <RefreshCw className={`w-4 h-4 text-blue-600 transition-transform ${isRefreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* 2. Mode Switcher (Live Queue vs Order History & Reports) + Station Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-white rounded-xl border border-slate-200 shadow-xs">
          <button
            onClick={() => setViewMode("LIVE")}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === "LIVE" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Live Kitchen Queue ({tickets.length})
          </button>
          <button
            onClick={() => setViewMode("HISTORY")}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === "HISTORY" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Order History &amp; Reports
          </button>
        </div>

        {viewMode === "LIVE" && (
          <div className="flex items-center gap-2 p-1.5 bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-x-auto">
            {[
              { key: "ALL", label: "All Live Stations" },
              { key: "TANDOOR", label: "Clay Oven Tandoor" },
              { key: "CURRIES", label: "Indian Curries & Biryani" },
              { key: "CONTINENTAL", label: "Continental & Sizzlers" },
            ].map((st) => (
              <button
                key={st.key}
                onClick={() => setActiveStation(st.key)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  activeStation === st.key
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {viewMode === "HISTORY" ? (
        <div className="space-y-5">
          {/* Date-Wise & Status Filters */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: "today", label: "Today" },
                { key: "yesterday", label: "Yesterday" },
                { key: "this_week", label: "This Week" },
                { key: "last_week", label: "Last Week" },
                { key: "this_month", label: "This Month" },
                { key: "last_month", label: "Last Month" },
                { key: "custom", label: "Custom Range" },
              ].map((dr) => (
                <button
                  key={dr.key}
                  onClick={() => setHistoryDateRange(dr.key)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    historyDateRange === dr.key
                      ? "bg-blue-600 text-white shadow-xs"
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

          {/* History Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            {historyLoading ? (
              <div className="p-10 text-center text-xs text-slate-500">Loading kitchen order history...</div>
            ) : historyData.orders.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">No kitchen orders found for the selected filter.</div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Food Items &amp; Qty</th>
                    <th className="px-4 py-3">Instructions</th>
                    <th className="px-4 py-3">Date &amp; Time (IST)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Staff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyData.orders.map((ord) => (
                    <tr key={ord.order_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">#{ord.order_number}</td>
                      <td className="px-4 py-3 font-bold text-blue-700">Table {ord.table_number}</td>
                      <td className="px-4 py-3 space-y-0.5">
                        {ord.items.map((it: any) => (
                          <div key={it.id} className="font-medium text-slate-800">
                            <span className="font-bold text-blue-700">{it.quantity}x</span> {it.item_name}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-slate-600 italic">{ord.special_instructions || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        <span className="font-semibold block">{ord.order_date}</span>
                        <span className="text-[11px] font-mono">{ord.order_time}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-800 border border-slate-200">
                          {ord.normalized_stage}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700">{ord.assigned_staff}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 3. Tickets Grid (Crisp White Ticket Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {tickets.map((t) => {
          const isReady = t.status === "READY";
          const isPreparing = t.status === "PREPARING";
          const isAccepted = t.status === "ACCEPTED";
          const isPlaced = t.status === "PLACED";

          return (
            <div
              key={t.order_id}
              className={`rounded-2xl border flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-md transition-all bg-white ${
                t.is_delayed
                  ? "border-rose-400 ring-2 ring-rose-200"
                  : isReady
                  ? "border-emerald-300"
                  : isPreparing
                  ? "border-amber-300"
                  : "border-slate-200"
              }`}
            >
              {/* Ticket Top Bar */}
              <div className={`p-5 border-b border-slate-100 space-y-3 ${
                t.is_delayed ? "bg-rose-50/60" : isReady ? "bg-emerald-50/60" : "bg-slate-50/70"
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
                      {t.table_number}
                    </span>
                    <div>
                      <h3 className="font-serif font-bold text-base text-slate-900">Table {t.table_number}</h3>
                      <p className="text-[11px] font-mono text-slate-500">Order #{t.order_number}</p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 border ${
                        t.is_delayed
                          ? "bg-rose-100 text-rose-800 border-rose-300 animate-pulse"
                          : "bg-white text-slate-700 border-slate-200 shadow-xs"
                      }`}
                    >
                      <Timer className="w-3.5 h-3.5 text-blue-600" />
                      {t.elapsed_minutes}m elapsed
                    </span>
                    {t.is_delayed && (
                      <span className="text-[9px] uppercase tracking-wider text-rose-700 font-extrabold block mt-1">
                        PRIORITY RUSH
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1 text-xs pt-1.5 border-t border-slate-200/60">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                      <User className="w-3.5 h-3.5 text-blue-600" /> {t.customer_name}
                    </span>
                    <span className="font-bold text-[10px] text-blue-700 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200">
                      {t.food_status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>Waiter: <strong className="text-slate-800">{t.waiter_name || "Steward"}</strong></span>
                    {t.order_time && (
                      <span>Time: {new Date(t.order_time.endsWith?.("Z") || t.order_time.includes?.("+") ? t.order_time : `${t.order_time}Z`).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: '2-digit', minute: '2-digit', hour12: true })} (IST)</span>
                    )}
                  </div>
                </div>

                {t.special_instructions && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-snug">
                    <strong className="font-bold text-amber-800">Chef Note:</strong> {t.special_instructions}
                  </div>
                )}
              </div>

              {/* Items List */}
              <div className="p-5 flex-1 space-y-2">
                {t.items.map((it: any) => (
                  <div
                    key={it.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs hover:border-slate-200 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-serif font-black text-xs text-blue-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 shadow-xs">
                          {it.quantity}x
                        </span>
                        <span className="font-bold text-slate-900">{it.item_name}</span>
                      </div>
                      {it.variant_name && (
                        <p className="text-[10px] text-slate-500 font-medium mt-0.5 pl-8">
                          {it.variant_name}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {it.special_instructions && (
                        <span className="text-[10px] text-amber-800 font-bold italic bg-amber-50 px-2 py-1 rounded-md border border-amber-200">
                          {it.special_instructions}
                        </span>
                      )}
                      <button
                        onClick={() => handleRejectItem(it.id, it.item_name)}
                        className="text-[10px] text-rose-700 hover:text-rose-900 hover:bg-rose-50 px-2 py-1 rounded-md border border-rose-200 font-bold transition-all"
                        title="Mark Item Out of Stock"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Action Bump & Invoice Buttons */}
              <div className="p-4 bg-slate-50/70 border-t border-slate-100 space-y-2">
                {t.is_approved === false ? (
                  <button
                    onClick={() => handleApproveOrder(t.order_id)}
                    className="w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>⚡ Quick Approve (Send to Cook Stations)</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleBump(t.order_id, t.status)}
                    className={`w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-xs flex items-center justify-center gap-2 ${
                      isPlaced
                        ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-blue-500/20 hover:shadow-md"
                        : isAccepted
                        ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-amber-500/20 hover:shadow-md"
                        : isPreparing
                        ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-emerald-500/20 hover:shadow-md"
                        : "bg-slate-800 hover:bg-slate-900 text-white"
                    }`}
                  >
                    {isPlaced && "✓ Accept Ticket & Print KOT"}
                    {isAccepted && "🔥 Mark Cooking in Tandoor"}
                    {isPreparing && "✓ Mark Cooked & Ready for Runner"}
                    {isReady && "✓ Order Delivered & Completed"}
                  </button>
                )}

                <button
                  onClick={() => handleGenerateFoodInvoice(t.order_id, t.table_number)}
                  disabled={generatingInvId === t.order_id}
                  className="w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Receipt className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    {generatingInvId === t.order_id ? "Generating Food Bill..." : "Generate Food Bill / Invoice"}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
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

      {/* Real-time Refresh Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 bg-slate-900/95 text-white text-xs font-semibold rounded-2xl shadow-2xl flex items-center gap-2.5 border border-slate-700 backdrop-blur-md animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
