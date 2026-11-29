"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { 
  CheckCircle2, Sparkles, Clock, ArrowRight, 
  MapPin, Utensils, Receipt, PhoneCall, Calendar
} from "lucide-react";
import { api } from "../../../lib/api";
import { LiveClock } from "@/components/LiveClock";
import { getLocalOrderHistory } from "../../../lib/offline/db";

export default function OrderConfirmationPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params?.orderId as string;

  const [order, setOrder] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    async function loadOrder() {
      if (!orderId) return;

      // 1. Check if this is an offline queued order
      if (orderId.startsWith("cli_")) {
        try {
          const history = await getLocalOrderHistory();
          const match = history.find((h: any) => h.id === orderId);
          if (match) {
            setOrder({
              id: match.id,
              order_number: match.order_number || `OFFLINE-${match.id.substring(4, 10).toUpperCase()}`,
              table_number: match.table_number,
              customer_name: match.customer_name,
              customer_phone: match.customer_phone,
              final_amount: match.total_amount,
              payment_method: match.payment_method,
              payment_status: "PENDING_AT_COUNTER",
              order_status: match.sync_status === "SYNCED" ? "WAITING_APPROVAL" : "SAVED_LOCALLY",
              sync_status: match.sync_status,
              items: (match.items || []).map((i: any, idx: number) => ({
                id: `off-item-${idx}`,
                item_name: i.name,
                quantity: i.quantity,
                total_price: (i.price || 0) * (i.quantity || 1)
              })),
              created_at: match.created_at,
              is_offline: true
            });
            setIsLoading(false);
            return;
          }
        } catch (_) {}
      }

      // 2. Fetch from server
      try {
        const data = await api.getOrder(orderId);
        setOrder(data);
      } catch (err: any) {
        // Fallback to local history
        try {
          const history = await getLocalOrderHistory();
          const match = history.find((h: any) => h.id === orderId || h.server_order_id === orderId);
          if (match) {
            setOrder({
              id: match.id,
              order_number: match.order_number,
              table_number: match.table_number,
              customer_name: match.customer_name,
              customer_phone: match.customer_phone,
              final_amount: match.total_amount,
              payment_method: match.payment_method,
              payment_status: "PENDING_AT_COUNTER",
              order_status: match.order_status,
              sync_status: match.sync_status,
              items: (match.items || []).map((i: any, idx: number) => ({
                id: `off-item-${idx}`,
                item_name: i.name,
                quantity: i.quantity,
                total_price: (i.price || 0) * (i.quantity || 1)
              })),
              created_at: match.created_at,
              is_offline: true
            });
            setIsLoading(false);
            return;
          }
        } catch (_) {}
        setError(err.message || "Unable to fetch order details.");
      } finally {
        setIsLoading(false);
      }
    }
    loadOrder();
  }, [orderId]);

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4 bg-[#F8FAFC]">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-500 font-medium">Retrieving your order confirmation...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4 bg-[#F8FAFC]">
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-sm text-rose-600 font-medium">{error || "Order not found."}</p>
          <a href="/menu" className="text-xs font-bold text-blue-600 hover:text-blue-800 underline">
            Back to Digital Menu
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 py-10 sm:py-16 selection:bg-blue-600/20 selection:text-blue-900">
      <div className="max-w-xl mx-auto px-4">
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden p-6 sm:p-8 space-y-6 text-center">
          {/* Animated Success Badge */}
          <div className="w-20 h-20 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border-2 border-emerald-200 shadow-sm">
            <CheckCircle2 className="w-10 h-10 animate-bounce" />
          </div>

          <div>
            {order.is_offline ? (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-300 rounded-2xl text-left space-y-1 shadow-sm">
                <div className="flex items-center gap-2 text-amber-800 font-bold text-xs">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                  <span>Offline Stored Order — Stored Locally ({order.sync_status || "SAVED_LOCALLY"})</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Your order has been captured securely on this device for Table {order.table_number}. The background sync engine will dispatch it to the restaurant floor terminal automatically when connection is restored.
                </p>
              </div>
            ) : null}
            <span className="text-xs font-bold uppercase tracking-widest text-blue-600 block">
              {order.is_offline ? "Order Captured Offline" : "Order Confirmed & Sent to Kitchen"}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              Thank You for Dining with Us!
            </h1>
            <p className="text-xs text-slate-600 mt-1.5 font-normal">
              Your order has been queued directly into the PUBLIQ kitchen &amp; bar display system.
            </p>
            <div className="mt-3 flex items-center justify-center">
              <LiveClock variant="badge" showSeconds={true} showDate={true} className="bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold shadow-xs" />
            </div>
          </div>

          {/* Key Reference Card */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-left text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-slate-600 font-semibold">Order Number:</span>
              <span className="font-mono font-bold text-sm text-slate-900">
                {order.order_number}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Bill Generated Date &amp; Time:
              </span>
              <span className="font-mono font-bold text-xs text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-200">
                {(() => {
                  const raw = order.created_at;
                  const dateObj = raw 
                    ? new Date(raw.endsWith("Z") || raw.includes("+") ? raw : `${raw}Z`)
                    : new Date();
                  return `${dateObj.toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: true,
                  })} (IST)`;
                })()}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-slate-600 font-semibold">Dining Location:</span>
              <span className="font-bold text-slate-900">
                {order.table_number ? `Dine-In • Table ${order.table_number}` : "Dine-In Table Service"}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-slate-600 font-semibold">Estimated Prep Time:</span>
              <span className="font-bold text-amber-600 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                ~{order.estimated_prep_time_minutes} minutes
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold">Payment Status:</span>
              <span className="font-bold px-2.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300">
                {order.payment_status} ({order.payment_method})
              </span>
            </div>
          </div>

          {/* Order Items Snapshot */}
          <div className="text-left space-y-2 border-t border-slate-100 pt-4">
            <span className="text-xs font-bold text-slate-800 block uppercase tracking-wider">Ordered Items:</span>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {order.items.map((item: any) => (
                <div key={item.id} className="flex justify-between text-xs text-slate-700">
                  <span>
                    {item.quantity}x {item.item_name} {item.variant_name ? `(${item.variant_name})` : ""}
                  </span>
                  <span className="font-serif font-bold text-slate-900">₹{item.total_price}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm text-slate-900">
              <span>{order.payment_status === "PAID" ? "Final Total Paid:" : "Total Payable at Table / Counter:"}</span>
              <span className="font-serif text-blue-700">₹{Number(order.final_amount).toFixed(2)}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-3 pt-2">
            <a
              href={`/track/${order.order_number}`}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs uppercase tracking-widest transition-all shadow-md flex items-center justify-center gap-2"
            >
              <span>Track Live Order Status</span>
              <ArrowRight className="w-4 h-4" />
            </a>

            <a
              href="/menu"
              className="block text-xs font-bold text-blue-600 hover:underline"
            >
              Add more items to this order
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
