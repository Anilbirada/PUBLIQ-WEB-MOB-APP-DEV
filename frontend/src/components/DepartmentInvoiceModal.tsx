"use client";

import React, { useState } from "react";
import { Printer, X, Download, CheckCircle2 } from "lucide-react";
import { PubliqLogo } from "./PubliqLogo";

interface DepartmentInvoiceModalProps {
  invoice: any;
  onClose: () => void;
}

export function DepartmentInvoiceModal({ invoice, onClose }: DepartmentInvoiceModalProps) {
  const [printMode, setPrintMode] = useState<"A4" | "THERMAL">("A4");

  if (!invoice) return null;

  const isCombined =
    invoice.invoice_type === "COMBINED_GST" ||
    invoice.department === "COMBINED" ||
    Array.isArray(invoice.food_items) ||
    Array.isArray(invoice.bar_items);

  const foodItems: any[] = isCombined
    ? invoice.food_items || []
    : invoice.department === "FOOD"
    ? invoice.items_json || invoice.items || []
    : [];

  const barItems: any[] = isCombined
    ? invoice.bar_items || []
    : invoice.department === "BEVERAGE"
    ? invoice.items_json || invoice.items || []
    : [];

  const allFallbackItems: any[] =
    foodItems.length === 0 && barItems.length === 0
      ? invoice.items_json || invoice.items || []
      : [];

  const foodSubtotal = Number(
    invoice.food_subtotal ??
      foodItems.reduce((s, it) => s + Number(it.total_price || 0), 0)
  );
  const barSubtotal = Number(
    invoice.bar_subtotal ??
      barItems.reduce((s, it) => s + Number(it.total_price || 0), 0)
  );
  const combinedSubtotal = Number(invoice.subtotal ?? foodSubtotal + barSubtotal);
  const discountAmount = Number(invoice.discount_amount ?? 0);
  const cgst = Number(invoice.cgst ?? 0);
  const sgst = Number(invoice.sgst ?? 0);
  const grandTotal = Number(invoice.grand_total ?? invoice.final_amount ?? 0);
  const isPaid =
    invoice.payment_status === "PAID" || invoice.status === "PAID";
  const amountPaid = Number(invoice.amount_paid ?? (isPaid ? grandTotal : 0));
  const balanceDue = Number(
    invoice.balance_due ?? (isPaid ? 0 : Math.max(0, grandTotal - amountPaid))
  );

  const createdRaw = invoice.created_at || invoice.invoice_date;
  const parsedDate = createdRaw
    ? new Date(
        typeof createdRaw === "string" &&
        !createdRaw.endsWith("Z") &&
        !createdRaw.includes("+") &&
        createdRaw.includes("T")
          ? `${createdRaw}Z`
          : createdRaw
      )
    : new Date();

  const invoiceDate =
    invoice.invoice_date && !String(invoice.invoice_date).includes("T")
      ? invoice.invoice_date
      : isNaN(parsedDate.getTime())
      ? new Date().toLocaleDateString("en-IN", { dateStyle: "medium" })
      : parsedDate.toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
        });

  const invoiceTime =
    invoice.invoice_time ||
    (isNaN(parsedDate.getTime())
      ? new Date().toLocaleTimeString("en-IN", { timeStyle: "short" })
      : parsedDate.toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          timeStyle: "short",
        }) + " IST");

  const handlePrint = (mode: "A4" | "THERMAL") => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const renderItemsTable = (title: string, list: any[], accentClass: string) => {
    if (!list || list.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <h4 className={`text-xs font-extrabold uppercase tracking-wider ${accentClass}`}>
          {title}
        </h4>
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Item Name</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2 text-right">Unit Price</th>
                <th className="py-2 px-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((it: any, idx: number) => (
                <tr key={idx}>
                  <td className="py-2 px-3 font-semibold text-slate-900">
                    {it.item_name}
                    {it.variant_name && (
                      <span className="block text-[10px] font-normal text-slate-500">
                        {it.variant_name}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-700">
                    {it.quantity}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-700">
                    ₹{Number(it.unit_price || 0).toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums font-bold text-slate-900">
                    ₹{Number(it.total_price || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 print:static print:bg-white print:p-0">
      <div
        className={`w-full bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-slate-900 print:shadow-none print:border-0 print:rounded-none print:max-h-none print:overflow-visible ${
          printMode === "THERMAL" ? "max-w-[380px] print:w-[80mm]" : "max-w-2xl print:max-w-none"
        }`}
      >
        {/* Top Modal Controls (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 print:hidden">
          <div className="flex items-center gap-2">
            {invoice.already_exists && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Existing Invoice (Reprint)</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handlePrint("A4")}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4 / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrint("THERMAL")}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Thermal 80mm</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900"
              aria-label="Close Invoice"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Official Restaurant Header */}
        <div className="text-center space-y-1.5 border-b border-slate-200 pb-4">
          <div className="flex justify-center">
            <PubliqLogo variant="full" size="sm" />
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
            PUBLIQ BAR &amp; RESTAURANT
          </h3>
          <p className="text-xs text-slate-600">
            {invoice.restaurant_address ||
              "Haragadde, Anekal Main Road, Bengaluru, Karnataka - 560105"}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
            <span>GSTIN: {invoice.gstin || "29AABCP1234F1Z9"}</span>
            <span>SAC: {invoice.sac_code || "996331"}</span>
            {invoice.fssai && <span>FSSAI: {invoice.fssai}</span>}
          </div>
          <div className="inline-block px-3 py-0.5 rounded-full bg-slate-100 text-slate-800 text-[11px] font-extrabold uppercase tracking-wider mt-1">
            OFFICIAL COMBINED GST TAX INVOICE
          </div>
        </div>

        {/* Invoice & Table Metadata */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Invoice Number
            </span>
            <span className="font-mono font-extrabold text-slate-900">
              {invoice.invoice_number || invoice.bill_number}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Invoice Date &amp; Time
            </span>
            <span className="font-semibold text-slate-900">
              {invoiceDate} • {invoiceTime}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Table Number
            </span>
            <span className="font-bold text-blue-700">
              Table {invoice.table_number || "Walk-in"}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-3 pt-1 border-t border-slate-200 flex flex-wrap justify-between gap-2">
            <span>
              Customer:{" "}
              <strong className="text-slate-900">
                {invoice.customer_name || "Dine-in Guest"}
              </strong>
            </span>
            <span>
              Phone:{" "}
              <strong className="text-slate-900">
                {invoice.customer_phone || "Walk-in"}
              </strong>
            </span>
          </div>
        </div>

        {/* FOOD ITEMS TABLE */}
        {renderItemsTable("FOOD ITEMS", foodItems, "text-orange-600")}

        {/* BAR & BEVERAGE ITEMS TABLE */}
        {renderItemsTable("BAR & BEVERAGE ITEMS", barItems, "text-blue-700")}

        {/* Fallback if legacy uncategorized */}
        {renderItemsTable("ORDERED ITEMS", allFallbackItems, "text-slate-700")}

        {/* BILL SUMMARY */}
        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs sm:text-sm">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 pb-1 border-b border-slate-200">
            BILL SUMMARY
          </div>
          {isCombined && (
            <>
              <div className="flex justify-between text-slate-700">
                <span>Food Subtotal</span>
                <span className="font-semibold">₹{foodSubtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Bar &amp; Beverage Subtotal</span>
                <span className="font-semibold">₹{barSubtotal.toFixed(2)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between text-slate-800 font-bold">
            <span>Combined Subtotal</span>
            <span>₹{combinedSubtotal.toFixed(2)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Applicable Discounts</span>
              <span>-₹{discountAmount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-700">
            <span>CGST (2.5%)</span>
            <span>₹{cgst.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-slate-700">
            <span>SGST (2.5%)</span>
            <span>₹{sgst.toFixed(2)}</span>
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-slate-300 text-base sm:text-lg font-extrabold text-slate-900">
            <span>TOTAL PAYABLE</span>
            <span className="text-blue-700">₹{grandTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Payment & Declaration Footer */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white p-3.5 rounded-2xl border border-slate-200">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Payment Method
            </span>
            <span className="font-bold text-slate-900">
              {invoice.payment_method || invoice.payment_mode || "PENDING"}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Payment Status
            </span>
            <span
              className={`font-extrabold ${
                isPaid ? "text-emerald-700" : "text-orange-600"
              }`}
            >
              {isPaid ? "PAID" : "UNPAID"}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Amount Paid
            </span>
            <span className="font-bold text-slate-900">₹{amountPaid.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Balance Due
            </span>
            <span className="font-bold text-slate-900">₹{balanceDue.toFixed(2)}</span>
          </div>
        </div>

        <div className="text-center text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-200">
          <p className="font-semibold text-slate-700">
            {invoice.authorized_signatory ||
              "Authorized Signatory — PUBLIQ Bar & Restaurant"}
          </p>
          <p>
            {invoice.gst_declaration ||
              "Tax Invoice under Section 31 of CGST Act, 2017 (SAC 996331). Thank you for dining with PUBLIQ!"}
          </p>
        </div>
      </div>
    </div>
  );
}
