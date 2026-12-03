"use client";

import React from "react";
import Link from "next/link";
import { FileText, ArrowLeft, UtensilsCrossed } from "lucide-react";

export default function InvoiceOnlyNoticePage() {
  return (
    <div className="min-h-[75vh] bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto">
          <FileText className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-bold text-slate-900">
            Invoice-Only Table Billing
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Online payment integration is disabled. Separate Food &amp; Bar GST invoices are generated directly by your Steward, Kitchen (KDS), Bar Admin, or Super Admin.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/menu"
            className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <UtensilsCrossed className="w-4 h-4" />
            <span>Browse Menu</span>
          </Link>
          <Link
            href="/"
            className="flex-1 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
