"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  X,
  HelpCircle,
  UtensilsCrossed,
  Grid3X3,
  Receipt,
  Users,
  FileText,
  Flame,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

interface HelpCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const HELP_GUIDES = [
  {
    id: "create-order",
    title: "How to Create an Order",
    icon: UtensilsCrossed,
    gradient: "from-blue-600 to-purple-600",
    link: "/waiter",
    linkLabel: "Open Waiter App",
    steps: [
      "Open the Waiter App or Tables screen.",
      "Tap an Available table (green) or Occupied table (orange).",
      "Choose Food Menu or Bar Menu and tap + Add on the items.",
      "Review the cart and tap Submit Order to send it for approval and preparation.",
    ],
  },
  {
    id: "transfer-table",
    title: "How to Manage or Switch a Table",
    icon: Grid3X3,
    gradient: "from-cyan-500 to-blue-600",
    link: "/admin/tables",
    linkLabel: "Open Tables",
    steps: [
      "Open Tables from the left menu.",
      "Green tables are Available; Orange tables are Occupied.",
      "Click any table to see active orders, guest details, or generate its QR code.",
      "Staff can move/reassign table orders from the Waiter App or Tables screen.",
    ],
  },
  {
    id: "generate-bill",
    title: "How to Generate a Bill & Collect Payment",
    icon: Receipt,
    gradient: "from-emerald-500 to-teal-600",
    link: "/admin/pos",
    linkLabel: "Open Billing & POS",
    steps: [
      "Open Billing & POS from the left menu.",
      "Click the occupied table on the left to view its ordered items.",
      "Select the payment method (UPI, Card, Cash, or Split).",
      "Click Settle & Generate GST Invoice, then click Print Bill.",
    ],
  },
  {
    id: "add-employees",
    title: "How to Add Employees",
    icon: Users,
    gradient: "from-purple-600 to-pink-500",
    link: "/admin/employees",
    linkLabel: "Open Employees",
    steps: [
      "Open Employees from the left menu.",
      "Click Add Employee.",
      "Enter the staff member's name, phone/email, and PIN or password.",
      "Select their role (Waiter, Cashier, Chef, Bar Staff, or Manager) and save.",
    ],
  },
  {
    id: "update-menus",
    title: "How to Update Food & Bar Menus",
    icon: FileText,
    gradient: "from-orange-500 to-pink-500",
    link: "/admin/menu/import",
    linkLabel: "Open Menu PDF Manager",
    steps: [
      "Open Food & Bar Menu and click Upload Menu PDF (or go to /admin/menu/import).",
      "Upload your Food Menu PDF or Bar Menu PDF.",
      "Check the extracted item names and prices (fix any item marked Needs Review).",
      "Click Publish Menu to update the live customer ordering page.",
    ],
  },
  {
    id: "kitchen-orders",
    title: "How to Manage Kitchen & Bar Orders",
    icon: Flame,
    gradient: "from-amber-500 to-orange-500",
    link: "/admin/kot",
    linkLabel: "Open Kitchen",
    steps: [
      "Kitchen staff open Kitchen; Bar staff open Bar.",
      "Each card shows the Order Number, Table Number, Items, and Order Time.",
      "Tap Start Preparing when cooking/pouring begins (status turns Orange).",
      "Tap Mark Ready when the order is ready to serve (status turns Green).",
    ],
  },
];

export default function HelpCenterModal({ isOpen, onClose }: HelpCenterModalProps) {
  const [activeGuideId, setActiveGuideId] = useState<string>(HELP_GUIDES[0].id);

  if (!isOpen) return null;

  const activeGuide = HELP_GUIDES.find((g) => g.id === activeGuideId) || HELP_GUIDES[0];
  const ActiveIcon = activeGuide.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="PUBLIQ Help Centre"
    >
      <div className="w-full max-w-4xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-sm">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="publiq-card-title">PUBLIQ Easy Help Centre</h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Simple step-by-step guides for owners, waiters, cashiers, kitchen, and bar staff
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
            aria-label="Close Help Centre"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Topic List */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 p-4 space-y-2 bg-slate-50/70">
            {HELP_GUIDES.map((guide) => {
              const Icon = guide.icon;
              const isSel = guide.id === activeGuide.id;
              return (
                <button
                  key={guide.id}
                  type="button"
                  onClick={() => setActiveGuideId(guide.id)}
                  className={`w-full text-left p-3.5 rounded-2xl border flex items-center gap-3 transition-all ${
                    isSel
                      ? "bg-white border-blue-500 shadow-sm ring-2 ring-blue-500/15"
                      : "bg-white/70 border-slate-200 hover:bg-white"
                  }`}
                >
                  <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${guide.gradient} text-white flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-bold text-slate-900 leading-snug">
                    {guide.title}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Guide */}
          <div className="md:col-span-7 p-6 flex flex-col justify-between space-y-6 bg-white">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${activeGuide.gradient} text-white flex items-center justify-center shadow-sm`}>
                  <ActiveIcon className="w-5 h-5" />
                </div>
                <h3 className="publiq-section-title">{activeGuide.title}</h3>
              </div>

              <div className="space-y-3 pt-2">
                {activeGuide.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200"
                  >
                    <span className="w-7 h-7 rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <p className="text-sm sm:text-base text-slate-800 font-medium leading-relaxed">
                      {step}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200">
                <CheckCircle2 className="w-4 h-4" />
                <span>Need more help? Every screen shows instructions at the top.</span>
              </div>

              <Link
                href={activeGuide.link}
                onClick={onClose}
                className={`px-5 py-2.5 rounded-xl bg-gradient-to-r ${activeGuide.gradient} text-white text-sm font-bold flex items-center gap-2 shadow-sm hover:opacity-95`}
              >
                <span>{activeGuide.linkLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
