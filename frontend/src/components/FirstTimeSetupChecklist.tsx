"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Sparkles,
  ArrowRight,
  SkipForward,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface SetupStep {
  id: string;
  number: number;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
  optional?: boolean;
}

const SETUP_STEPS: SetupStep[] = [
  {
    id: "restaurant_details",
    number: 1,
    title: "Add Restaurant Details",
    description: "Set your restaurant name, address, phone number, and 5% GST billing details.",
    href: "/admin/enterprise",
    actionLabel: "Restaurant Setup",
  },
  {
    id: "upload_logo",
    number: 2,
    title: "Upload Restaurant Logo",
    description: "Verify or update your PUBLIQ restaurant logo and welcome banner.",
    href: "/admin/cms",
    actionLabel: "Logo & Website",
    optional: true,
  },
  {
    id: "food_menu",
    number: 3,
    title: "Add Food Menu",
    description: "Upload your Food Menu PDF or review dishes and prices.",
    href: "/admin/menu/import",
    actionLabel: "Food Menu",
  },
  {
    id: "bar_menu",
    number: 4,
    title: "Add Bar Menu",
    description: "Upload your Bar Menu PDF or review drinks and bottle/peg prices.",
    href: "/admin/menu/import",
    actionLabel: "Bar Menu",
    optional: true,
  },
  {
    id: "tables",
    number: 5,
    title: "Add Tables",
    description: "Set up your dining tables and generate QR codes for guest ordering.",
    href: "/admin/tables",
    actionLabel: "Tables",
  },
  {
    id: "employees",
    number: 6,
    title: "Create Employee Accounts",
    description: "Add Waiters, Cashiers, Kitchen Chefs, and Bar Staff so they can log in.",
    href: "/admin/employees",
    actionLabel: "Employees",
  },
  {
    id: "kitchen_bar",
    number: 7,
    title: "Configure Kitchen and Bar",
    description: "Open Kitchen and Bar screens to verify order routing works.",
    href: "/admin/kot",
    actionLabel: "Kitchen & Bar",
    optional: true,
  },
  {
    id: "complete",
    number: 8,
    title: "Complete Setup",
    description: "Confirm everything is ready for daily restaurant service.",
    href: "/admin/pos",
    actionLabel: "Open Billing",
  },
];

const STORAGE_KEY = "publiq_setup_completed_steps_v1";
const DISMISSED_KEY = "publiq_setup_checklist_dismissed_v1";

export default function FirstTimeSetupChecklist() {
  const [completedIds, setCompletedIds] = useState<string[]>([
    "restaurant_details",
    "upload_logo",
    "food_menu",
    "bar_menu",
    "tables",
  ]);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setCompletedIds(JSON.parse(saved));
      }
      if (localStorage.getItem(DISMISSED_KEY) === "true") {
        setIsDismissed(true);
      }
    } catch (_) {}
  }, []);

  const toggleStep = (id: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, "true");
    } catch (_) {}
  };

  if (isDismissed) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setIsDismissed(false);
            try {
              localStorage.removeItem(DISMISSED_KEY);
            } catch (_) {}
          }}
          className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Show Restaurant Setup Guide</span>
        </button>
      </div>
    );
  }

  const completedCount = completedIds.length;
  const totalCount = SETUP_STEPS.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return (
    <section className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Top Banner */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-purple-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-white text-[11px] font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Restaurant Setup: {completedCount} of {totalCount} completed</span>
          </div>
          <h2 className="publiq-section-title pt-1">
            Welcome to PUBLIQ! Let&apos;s set up your restaurant.
          </h2>
          <p className="text-sm text-slate-600">
            Follow these simple steps in order, or skip optional steps and finish them later.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCollapsed((c) => !c)}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 hover:bg-slate-50"
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            <span>{isCollapsed ? "Show Steps" : "Hide Steps"}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-50"
          >
            Finish Later
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 bg-slate-100 w-full">
        <div
          className="h-full bg-gradient-to-r from-blue-600 via-purple-600 to-emerald-500 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Steps Grid */}
      {!isCollapsed && (
        <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {SETUP_STEPS.map((step) => {
            const done = completedIds.includes(step.id);
            return (
              <div
                key={step.id}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ${
                  done
                    ? "bg-emerald-50/50 border-emerald-200"
                    : "bg-white border-slate-200 hover:border-blue-300 shadow-2xs"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className="inline-flex items-center gap-2 text-left"
                      title={done ? "Mark as not done" : "Mark step as done"}
                    >
                      {done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-300 hover:text-blue-500 shrink-0" />
                      )}
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Step {step.number}
                      </span>
                    </button>
                    {step.optional && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        Optional
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{step.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{step.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <Link
                    href={step.href}
                    className="text-xs font-bold text-blue-600 hover:text-purple-600 inline-flex items-center gap-1"
                  >
                    <span>{step.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  {!done && step.optional && (
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                    >
                      <SkipForward className="w-3 h-3" />
                      <span>Skip</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
